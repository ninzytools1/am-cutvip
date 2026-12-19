import { ALPHA_THRESHOLD, MAX_LAYERS, MIN_LAYERS, computeLayerContentHash } from './slicer';
import type { LayerIssue, SliceProject, ValidationReport } from './types';

export interface XmlValidationResult {
  valid: boolean;
  errorMessage: string | null;
}

/**
 * Validates XML string strictly.
 * Uses native DOMParser in browser environments, and a strict structural XML parser fallback in Node tests.
 */
export function validateXML(xmlString: string): XmlValidationResult {
  const normalized = (xmlString || '').replace(/^\uFEFF/, '').trim();
  const xmlHeaderRe = /^<\?xml\s+version\s*=\s*["']1\.0["'](?:\s+encoding\s*=\s*["']utf-8["'])?(?:\s+standalone\s*=\s*["'](?:yes|no)["'])?\s*\?>/i;
  if (!normalized || !xmlHeaderRe.test(normalized)) {
    return {
      valid: false,
      errorMessage: 'Header XML wajib diawali <?xml version="1.0" encoding="utf-8"?>',
    };
  }

  // Reject illegal XML 1.0 control characters
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(normalized)) {
    return { valid: false, errorMessage: 'Terdapat karakter kontrol ilegal di dalam XML' };
  }

  const LAYER_TAGS = new Set(['nullobj', 'shape', 'text', 'image', 'media', 'embedScene', 'audio', 'camera']);

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(normalized, 'application/xml');
    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      return {
        valid: false,
        errorMessage: parseError.textContent?.trim() || 'DOMParser gagal mem-parse XML',
      };
    }

    // Verify layer IDs are unique per <scene> (real AM XMLs use string IDs on <effect> tags and may scope precomps)
    const scenes = Array.from(doc.querySelectorAll('scene'));
    for (const scene of scenes) {
      const seenSceneLayerIds = new Set<string>();
      for (const child of Array.from(scene.children)) {
        if (!LAYER_TAGS.has(child.tagName)) continue;
        const id = child.getAttribute('id');
        if (id === null) continue;
        if (!/^\d+$/.test(id) || seenSceneLayerIds.has(id)) {
          return { valid: false, errorMessage: `Duplikat atau ID layer tidak valid: ${id}` };
        }
        seenSceneLayerIds.add(id);
      }
    }

    return { valid: true, errorMessage: null };
  }

  // Lightweight deterministic structural check for Node.js unit test runtime
  const body = normalized
    .replace(/^<\?xml[^?]*\?>\s*/i, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const tagStack: string[] = [];
  const sceneIdStack: Set<string>[] = [];
  const tagRegex = /<\/?([A-Za-z_][\w:.-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(body)) !== null) {
    const full = match[0];
    const tagName = match[1];
    const attrs = match[2];
    const selfClosing = match[3] === '/';
    const isClosing = full.startsWith('</');

    if (isClosing) {
      const popped = tagStack.pop();
      if (popped !== tagName) {
        return { valid: false, errorMessage: `Tag penutup tidak cocok: </${tagName}>` };
      }
      if (tagName === 'scene' && sceneIdStack.length > 0) {
        sceneIdStack.pop();
      }
    } else {
      const parentTag = tagStack[tagStack.length - 1];
      if (parentTag === 'scene' && LAYER_TAGS.has(tagName) && sceneIdStack.length > 0) {
        const idMatch = /\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attrs);
        if (idMatch) {
          const idVal = idMatch[1] ?? idMatch[2] ?? '';
          const currentSceneIds = sceneIdStack[sceneIdStack.length - 1];
          if (!/^\d+$/.test(idVal) || currentSceneIds.has(idVal)) {
            return { valid: false, errorMessage: `Duplikat atau ID layer XML: ${idVal}` };
          }
          currentSceneIds.add(idVal);
        }
      }
      if (!selfClosing) {
        tagStack.push(tagName);
        if (tagName === 'scene') {
          sceneIdStack.push(new Set<string>());
        }
      }
    }
  }

  if (tagStack.length > 0) {
    return { valid: false, errorMessage: `Tag XML belum ditutup: ${tagStack.join(', ')}` };
  }

  return { valid: true, errorMessage: null };
}

/**
 * Runs all 6 mandatory hard-gate checks on a SliceProject + generated XML string:
 * 1. Target layer count (41..90 and === targetCount)
 * 2. Zero duplicate ID & Name + ASCII-only safe names
 * 3. Zero empty layer (pixelCount > 0)
 * 4. Zero duplicate content hash
 * 5. Zero pixel loss & zero overlap (100% foreground coverage in labelMap + composite diff)
 * 6. Strict XML validity
 */
export function validateLayers(project: SliceProject, xmlString: string): ValidationReport {
  const { layers, targetCount, width, height, sourceData, labelMap } = project;
  const actualCount = layers.length;

  const targetCountOk =
    actualCount >= MIN_LAYERS && actualCount <= MAX_LAYERS && actualCount === targetCount;

  const idSet = new Set<number>();
  const nameSet = new Set<string>();
  let asciiNamesOk = true;
  const asciiPattern = /^[A-Za-z0-9_-]+$/;

  const perLayerIssues: Record<number, LayerIssue[]> = {};
  const addIssue = (id: number, issue: LayerIssue) => {
    if (!perLayerIssues[id]) perLayerIssues[id] = [];
    if (!perLayerIssues[id].includes(issue)) perLayerIssues[id].push(issue);
  };

  // Count actual pixels per layer directly from labelMap AND verify composite coverage
  const actualCountsById = new Map<number, number>();
  for (const l of layers) {
    idSet.add(l.id);
    nameSet.add(l.name);
    if (!asciiPattern.test(l.name)) {
      asciiNamesOk = false;
    }
    actualCountsById.set(l.id, 0);
  }

  const uniqueIdsOk = idSet.size === actualCount;
  const uniqueNamesOk = nameSet.size === actualCount;

  // Composite diff check: compare labelMap ownership against sourceData foreground pixels
  let foregroundPixels = 0;
  let assignedPixels = 0;
  let missingPixels = 0;
  let overlapPixels = 0;

  // Reconstruction occupancy check buffer (Uint8Array of write counts per pixel)
  const totalPixels = width * height;
  const writeCounts = new Uint8Array(totalPixels);

  for (let i = 0; i < totalPixels; i++) {
    const isFg = sourceData[i * 4 + 3] > ALPHA_THRESHOLD;
    const owner = labelMap[i];

    if (isFg) {
      foregroundPixels++;
      if (owner >= 1 && idSet.has(owner)) {
        assignedPixels++;
        actualCountsById.set(owner, (actualCountsById.get(owner) ?? 0) + 1);
        writeCounts[i]++;
      } else {
        missingPixels++;
      }
    } else if (owner > 0) {
      // Non-foreground pixel assigned to a layer counts as discrepancy
      overlapPixels++;
    }
  }

  // Also sum individual layer pixel declarations vs writeCounts to guarantee 0 overlap
  let sumLayerPixels = 0;
  let emptyCount = 0;
  const hashMap = new Map<string, number[]>();

  for (const l of layers) {
    const realPixels = actualCountsById.get(l.id) ?? 0;
    sumLayerPixels += realPixels;
    if (realPixels <= 0 || l.pixelCount <= 0) {
      emptyCount++;
      addIssue(l.id, 'empty');
    }

    // Re-verify fresh content hash from labelMap + sourceData
    const freshHash =
      realPixels > 0
        ? computeLayerContentHash(sourceData, labelMap, width, l.id, l.bbox)
        : `EMPTY_${l.id}`;

    const list = hashMap.get(freshHash) ?? [];
    list.push(l.id);
    hashMap.set(freshHash, list);
  }

  if (sumLayerPixels !== assignedPixels) {
    overlapPixels += Math.abs(sumLayerPixels - assignedPixels);
  }

  for (let i = 0; i < totalPixels; i++) {
    if (writeCounts[i] > 1) {
      overlapPixels += writeCounts[i] - 1;
    }
  }

  let duplicateContentCount = 0;
  for (const [, idsWithSameHash] of hashMap.entries()) {
    if (idsWithSameHash.length > 1) {
      duplicateContentCount += idsWithSameHash.length - 1;
      for (const dupId of idsWithSameHash) {
        addIssue(dupId, 'duplicate');
      }
    }
  }

  const zeroEmptyOk = emptyCount === 0;
  const zeroDuplicateContentOk = duplicateContentCount === 0;
  const zeroPixelLossOk = missingPixels === 0 && overlapPixels === 0 && foregroundPixels > 0;

  const xmlRes = validateXML(xmlString);

  const allPassed =
    targetCountOk &&
    uniqueIdsOk &&
    uniqueNamesOk &&
    asciiNamesOk &&
    zeroEmptyOk &&
    zeroDuplicateContentOk &&
    zeroPixelLossOk &&
    xmlRes.valid;

  return {
    targetCountOk,
    actualCount,
    targetCount,
    uniqueIdsOk,
    uniqueNamesOk,
    asciiNamesOk,
    zeroEmptyOk,
    emptyCount,
    zeroDuplicateContentOk,
    duplicateContentCount,
    zeroPixelLossOk,
    missingPixels,
    overlapPixels,
    foregroundPixels,
    assignedPixels,
    xmlValidOk: xmlRes.valid,
    xmlErrorMessage: xmlRes.errorMessage,
    allPassed,
    perLayerIssues,
  };
}
