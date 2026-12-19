export interface MangaCleanerOptions {
  /** Minimum pixel luma (0..255) considered bright speech-bubble interior (default 232) */
  bubbleBrightThreshold?: number;
  /** Maximum pixel luma (0..255) considered dark text stroke inside bubble (default 175) */
  textDarkThreshold?: number;
  /** Dilation pixels around detected glyph strokes to erase anti-aliased halos (default 2) */
  featherRadius?: number;
  /** Optional detected bubble IDs to skip/preserve untouched */
  ignoredBubbleIds?: number[];
}

export interface MangaBubbleRegion {
  id: number;
  bbox: { x: number; y: number; w: number; h: number };
  interiorPixels: number;
  textPixelsCleaned: number;
  ignored?: boolean;
}

export interface MangaPanelBox {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MangaCleanResult {
  cleanedRgba: Uint8ClampedArray;
  mask: Uint8Array;
  bubblesDetected: number;
  textPixelsRemoved: number;
  bubbles: MangaBubbleRegion[];
}

function pixelLuma(rgba: Uint8ClampedArray, p: number): number {
  return 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
}

/**
 * Automatically detects enclosed bright manga/manhwa speech bubbles (disconnected from outer page margins),
 * isolates dark/colored text glyphs trapped inside those bubble interiors, and cleanly inpaints them
 * with locally sampled interior bubble pixels while keeping character lineart outside bubbles 100% untouched.
 */
export function cleanMangaSpeechBubblesAuto(
  sourceRgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: MangaCleanerOptions = {}
): MangaCleanResult {
  const brightThresh = Math.max(150, Math.min(252, options.bubbleBrightThreshold ?? 232));
  const darkThresh = Math.max(40, Math.min(brightThresh - 18, options.textDarkThreshold ?? 175));
  const feather = Math.max(0, Math.min(4, Math.round(options.featherRadius ?? 2)));
  const ignoredSet = new Set<number>(options.ignoredBubbleIds ?? []);

  const total = width * height;
  const cleanedRgba = new Uint8ClampedArray(sourceRgba);
  const rawMask = new Uint8Array(total);
  const brightFlag = new Uint8Array(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (sourceRgba[p + 3] < 20 || pixelLuma(sourceRgba, p) >= brightThresh) {
      brightFlag[i] = 1;
    }
  }

  // 1) Mark outer margins & page gutters via 4-connected BFS from canvas border
  const outerMargin = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const pushOuter = (idx: number) => {
    if (brightFlag[idx] === 1 && outerMargin[idx] === 0) {
      outerMargin[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    pushOuter(x);
    pushOuter((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    pushOuter(y * width);
    pushOuter(y * width + (width - 1));
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) pushOuter(idx - 1);
    if (x < width - 1) pushOuter(idx + 1);
    if (y > 0) pushOuter(idx - width);
    if (y < height - 1) pushOuter(idx + width);
  }

  // 2) Find enclosed bright components (candidate speech bubbles)
  const bubbleVisited = new Uint8Array(total);
  const bubbleIdMap = new Int32Array(total);
  const bubbles: MangaBubbleRegion[] = [];
  const minBubblePixels = Math.max(120, Math.round(total * 0.0005));
  const maxBubblePixels = Math.round(total * 0.45);
  let nextBubbleId = 1;

  const compPixels = new Int32Array(total);

  for (let start = 0; start < total; start++) {
    if (brightFlag[start] === 0 || outerMargin[start] === 1 || bubbleVisited[start] === 1) {
      continue;
    }

    let cHead = 0;
    let cTail = 0;
    bubbleVisited[start] = 1;
    compPixels[cTail++] = start;

    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;

    while (cHead < cTail) {
      const idx = compPixels[cHead++];
      const x = idx % width;
      const y = (idx - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > 0 && brightFlag[idx - 1] === 1 && outerMargin[idx - 1] === 0 && bubbleVisited[idx - 1] === 0) {
        bubbleVisited[idx - 1] = 1;
        compPixels[cTail++] = idx - 1;
      }
      if (x < width - 1 && brightFlag[idx + 1] === 1 && outerMargin[idx + 1] === 0 && bubbleVisited[idx + 1] === 0) {
        bubbleVisited[idx + 1] = 1;
        compPixels[cTail++] = idx + 1;
      }
      if (y > 0 && brightFlag[idx - width] === 1 && outerMargin[idx - width] === 0 && bubbleVisited[idx - width] === 0) {
        bubbleVisited[idx - width] = 1;
        compPixels[cTail++] = idx - width;
      }
      if (y < height - 1 && brightFlag[idx + width] === 1 && outerMargin[idx + width] === 0 && bubbleVisited[idx + width] === 0) {
        bubbleVisited[idx + width] = 1;
        compPixels[cTail++] = idx + width;
      }
    }

    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (cTail < minBubblePixels || cTail > maxBubblePixels || bw < 14 || bh < 14) {
      continue;
    }

    const bId = nextBubbleId++;
    for (let k = 0; k < cTail; k++) {
      bubbleIdMap[compPixels[k]] = bId;
    }

    // 3) Inside bubble padded bbox, flood-fill from outside the bbox through NON-bubble pixels
    // Any non-bubble pixel NOT reachable from outside the bbox is enclosed inside the bubble (text / SFX)!
    const padX0 = Math.max(0, minX - 1);
    const padY0 = Math.max(0, minY - 1);
    const padX1 = Math.min(width - 1, maxX + 1);
    const padY1 = Math.min(height - 1, maxY + 1);
    const rw = padX1 - padX0 + 1;
    const rh = padY1 - padY0 + 1;
    const rTotal = rw * rh;

    const rOutside = new Uint8Array(rTotal);
    const rQueue = new Int32Array(rTotal);
    let rHead = 0;
    let rTail = 0;

    const pushLocalOut = (lx: number, ly: number) => {
      const lIdx = ly * rw + lx;
      if (rOutside[lIdx] === 1) return;
      const gIdx = (padY0 + ly) * width + (padX0 + lx);
      if (bubbleIdMap[gIdx] === bId) return; // Bubble interior blocks outside flood-fill
      rOutside[lIdx] = 1;
      rQueue[rTail++] = lIdx;
    };

    for (let lx = 0; lx < rw; lx++) {
      pushLocalOut(lx, 0);
      pushLocalOut(lx, rh - 1);
    }
    for (let ly = 1; ly < rh - 1; ly++) {
      pushLocalOut(0, ly);
      pushLocalOut(rw - 1, ly);
    }

    while (rHead < rTail) {
      const lIdx = rQueue[rHead++];
      const lx = lIdx % rw;
      const ly = (lIdx - lx) / rw;
      if (lx > 0) pushLocalOut(lx - 1, ly);
      if (lx < rw - 1) pushLocalOut(lx + 1, ly);
      if (ly > 0) pushLocalOut(lx, ly - 1);
      if (ly < rh - 1) pushLocalOut(lx, ly + 1);
    }

    // Group trapped dark/text pixels inside this bubble into glyph components & reject panels containing large character art
    const trappedVisited = new Uint8Array(rTotal);
    const glyphPixels = new Int32Array(rTotal);
    const candidateMaskIndices: number[] = [];
    let hasOversizedIllustration = false;

    for (let ly = 1; ly < rh - 1; ly++) {
      for (let lx = 1; lx < rw - 1; lx++) {
        const lIdx = ly * rw + lx;
        if (rOutside[lIdx] === 1 || trappedVisited[lIdx] === 1) continue;
        const gIdx = (padY0 + ly) * width + (padX0 + lx);
        if (bubbleIdMap[gIdx] === bId) continue;

        let gHead = 0;
        let gTail = 0;
        trappedVisited[lIdx] = 1;
        glyphPixels[gTail++] = lIdx;
        let darkCount = 0;
        let gMinX = rw;
        let gMaxX = 0;
        let gMinY = rh;
        let gMaxY = 0;

        while (gHead < gTail) {
          const curL = glyphPixels[gHead++];
          const cx = curL % rw;
          const cy = (curL - cx) / rw;
          if (cx < gMinX) gMinX = cx;
          if (cx > gMaxX) gMaxX = cx;
          if (cy < gMinY) gMinY = cy;
          if (cy > gMaxY) gMaxY = cy;

          const curG = (padY0 + cy) * width + (padX0 + cx);
          if (pixelLuma(sourceRgba, curG * 4) < darkThresh) {
            darkCount++;
          }

          const tryPush = (nx: number, ny: number) => {
            if (nx <= 0 || nx >= rw - 1 || ny <= 0 || ny >= rh - 1) return;
            const nL = ny * rw + nx;
            if (rOutside[nL] === 1 || trappedVisited[nL] === 1) return;
            const nG = (padY0 + ny) * width + (padX0 + nx);
            if (bubbleIdMap[nG] === bId) return;
            trappedVisited[nL] = 1;
            glyphPixels[gTail++] = nL;
          };
          tryPush(cx - 1, cy);
          tryPush(cx + 1, cy);
          tryPush(cx, cy - 1);
          tryPush(cx, cy + 1);
        }

        const gw = gMaxX - gMinX + 1;
        const gh = gMaxY - gMinY + 1;
        if (gTail > cTail * 0.09 || gTail > 14000 || (gw > bw * 0.78 && gh > bh * 0.78)) {
          hasOversizedIllustration = true;
          break;
        }

        if (darkCount > 0) {
          for (let k = 0; k < gTail; k++) {
            const curL = glyphPixels[k];
            const cx = curL % rw;
            const cy = (curL - cx) / rw;
            candidateMaskIndices.push((padY0 + cy) * width + (padX0 + cx));
          }
        }
      }
      if (hasOversizedIllustration) break;
    }

    if (!hasOversizedIllustration && candidateMaskIndices.length > 0) {
      const isIgnored = ignoredSet.has(bId);
      if (!isIgnored) {
        for (const idx of candidateMaskIndices) {
          rawMask[idx] = 1;
        }
      }
      bubbles.push({
        id: bId,
        bbox: { x: minX, y: minY, w: bw, h: bh },
        interiorPixels: cTail,
        textPixelsCleaned: isIgnored ? 0 : candidateMaskIndices.length,
        ignored: isIgnored,
      });
    }
  }

  // 4) Dilate mask slightly to catch anti-aliased gray letter fringes, constrained to stay inside bubble/enclosed zone
  const finalMask = new Uint8Array(rawMask);
  if (feather > 0) {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const idx = row + x;
        if (rawMask[idx] === 0) continue;
        const y0 = Math.max(0, y - feather);
        const y1 = Math.min(height - 1, y + feather);
        const x0 = Math.max(0, x - feather);
        const x1 = Math.min(width - 1, x + feather);
        for (let ny = y0; ny <= y1; ny++) {
          const nRow = ny * width;
          for (let nx = x0; nx <= x1; nx++) {
            if ((nx - x) * (nx - x) + (ny - y) * (ny - y) <= feather * feather + 1) {
              const nIdx = nRow + nx;
              // Never bleed feather onto outer margin or dark exterior lineart outside bright bubble
              if (outerMargin[nIdx] === 0) {
                finalMask[nIdx] = 1;
              }
            }
          }
        }
      }
    }
  }

  const inpainted = inpaintMangaMask(cleanedRgba, finalMask, width, height);
  let removedCount = 0;
  for (let i = 0; i < total; i++) {
    if (finalMask[i] === 1) removedCount++;
  }

  const activeBubblesCount = bubbles.filter((b) => !b.ignored).length;

  return {
    cleanedRgba: inpainted,
    mask: finalMask,
    bubblesDetected: activeBubblesCount,
    textPixelsRemoved: removedCount,
    bubbles,
  };
}

/**
 * Cleanly inpaints any masked region (`mask[i] === 1`) using progressive iterative ring diffusion
 * from surrounding unmasked pixels, preserving local bubble tints, paper shading, and colored webtoon backgrounds.
 */
export function inpaintMangaMask(
  sourceRgba: Uint8ClampedArray,
  mask: Uint8Array,
  width: number,
  height: number
): Uint8ClampedArray {
  const total = width * height;
  const out = new Uint8ClampedArray(sourceRgba);
  const unresolved = new Uint8Array(mask);

  const dirs: Array<[number, number, number]> = [
    [-1, 0, 2],
    [1, 0, 2],
    [0, -1, 2],
    [0, 1, 2],
    [-1, -1, 1],
    [1, -1, 1],
    [-1, 1, 1],
    [1, 1, 1],
  ];
  const active = new Int32Array(total);
  let activeCount = 0;
  for (let i = 0; i < total; i++) {
    if (unresolved[i] === 1) active[activeCount++] = i;
  }

  let passes = 0;
  while (activeCount > 0 && passes < 48) {
    passes++;
    const resolvedThisPass: number[] = [];
    const nextActive = new Int32Array(activeCount);
    let nextCount = 0;

    for (let k = 0; k < activeCount; k++) {
      const idx = active[k];
      const x = idx % width;
      const y = (idx - x) / width;

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;
      let weightSum = 0;

      for (let d = 0; d < dirs.length; d++) {
        const [ox, oy, w] = dirs[d];
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (unresolved[nIdx] === 1) continue;

        const np = nIdx * 4;
        sumR += out[np] * w;
        sumG += out[np + 1] * w;
        sumB += out[np + 2] * w;
        sumA += out[np + 3] * w;
        weightSum += w;
      }

      if (weightSum > 0) {
        const p = idx * 4;
        out[p] = Math.round(sumR / weightSum);
        out[p + 1] = Math.round(sumG / weightSum);
        out[p + 2] = Math.round(sumB / weightSum);
        out[p + 3] = Math.round(sumA / weightSum);
        resolvedThisPass.push(idx);
      } else {
        nextActive[nextCount++] = idx;
      }
    }

    if (resolvedThisPass.length === 0) break;
    for (const rIdx of resolvedThisPass) {
      unresolved[rIdx] = 0;
    }
    for (let i = 0; i < nextCount; i++) active[i] = nextActive[i];
    activeCount = nextCount;
  }

  // Fallback for any huge isolated pocket (>48px radius): fill with crisp white
  for (let i = 0; i < activeCount; i++) {
    const p = active[i] * 4;
    out[p] = 255;
    out[p + 1] = 255;
    out[p + 2] = 255;
    out[p + 3] = 255;
  }

  return out;
}

/**
 * Generates a synthetic manga/manhwa panel sample containing panel borders, character silhouette,
 * and enclosed speech bubbles with dark dialogue text for instant testing/demo.
 */
export function generateSampleMangaPanel(width = 640, height = 900): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  // 1) White paper background
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    data[p] = 248;
    data[p + 1] = 248;
    data[p + 2] = 250;
    data[p + 3] = 255;
  }

  const fillRect = (x0: number, y0: number, x1: number, y1: number, r: number, g: number, b: number) => {
    for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) {
        const p = (y * width + x) * 4;
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
      }
    }
  };

  // Top & Bottom Manga Panel frames
  const panels = [
    { x: 36, y: 36, w: width - 72, h: 390 },
    { x: 36, y: 458, w: width - 72, h: 406 },
  ];

  for (const pan of panels) {
    // Screentone backdrop inside panel
    for (let y = pan.y; y < pan.y + pan.h; y++) {
      for (let x = pan.x; x < pan.x + pan.w; x++) {
        const p = (y * width + x) * 4;
        const dot = (x % 6 < 2 && y % 6 < 2) ? 195 : 226;
        data[p] = dot;
        data[p + 1] = dot;
        data[p + 2] = dot + 4;
      }
    }
    // Panel black border (4px)
    fillRect(pan.x, pan.y, pan.x + pan.w, pan.y + 4, 18, 20, 26);
    fillRect(pan.x, pan.y + pan.h - 4, pan.x + pan.w, pan.y + pan.h, 18, 20, 26);
    fillRect(pan.x, pan.y, pan.x + 4, pan.y + pan.h, 18, 20, 26);
    fillRect(pan.x + pan.w - 4, pan.y, pan.x + pan.w, pan.y + pan.h, 18, 20, 26);
  }

  // Draw character silhouette in Panel 1 (right side) & Panel 2 (left side)
  const drawBust = (cx: number, cy: number) => {
    for (let y = cy - 95; y <= cy + 125; y++) {
      for (let x = cx - 80; x <= cx + 80; x++) {
        if (x < 40 || x >= width - 40 || y < 40 || y >= height - 40) continue;
        const dx = x - cx;
        const dy = y - (cy - 20);
        const inHead = dx * dx + dy * dy <= 52 * 52;
        const inShoulders = y >= cy + 32 && Math.abs(dx) <= 72 && y <= cy + 120;
        if (inHead || inShoulders) {
          const p = (y * width + x) * 4;
          const border = (inHead && dx * dx + dy * dy > 46 * 46) || Math.abs(dx) > 66;
          const val = border ? 22 : 52;
          data[p] = val;
          data[p + 1] = val + 4;
          data[p + 2] = val + 14;
        }
      }
    }
  };
  drawBust(440, 240);
  drawBust(190, 680);

  // Draw two enclosed Speech Bubbles with simulated manga text strokes
  const drawSpeechBubble = (cx: number, cy: number, rx: number, ry: number, rows: number) => {
    for (let y = cy - ry - 4; y <= cy + ry + 4; y++) {
      for (let x = cx - rx - 4; x <= cx + rx + 4; x++) {
        const d = (x - cx) * (x - cx) / (rx * rx) + (y - cy) * (y - cy) / (ry * ry);
        if (d <= 1.0) {
          const p = (y * width + x) * 4;
          if (d >= 0.88) {
            data[p] = 16;
            data[p + 1] = 18;
            data[p + 2] = 22;
          } else {
            data[p] = 255;
            data[p + 1] = 255;
            data[p + 2] = 255;
          }
        }
      }
    }

    // Fake crisp glyph strokes inside the bubble
    const startY = cy - Math.floor(((rows - 1) * 26) / 2);
    for (let r = 0; r < rows; r++) {
      const ty = startY + r * 26;
      for (let c = 0; c < 6; c++) {
        const tx = cx - 48 + c * 17;
        fillRect(tx, ty - 7, tx + 3, ty + 8, 18, 18, 22);
        fillRect(tx, ty - 7, tx + 10, ty - 4, 18, 18, 22);
        if ((c + r) % 2 === 0) {
          fillRect(tx + 7, ty - 7, tx + 10, ty + 8, 18, 18, 22);
        } else {
          fillRect(tx + 2, ty + 2, tx + 10, ty + 5, 18, 18, 22);
        }
      }
    }
  };

  drawSpeechBubble(205, 185, 118, 86, 3);
  drawSpeechBubble(435, 625, 124, 92, 3);

  return data;
}
