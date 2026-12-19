export type CanvasAspectPreset = '9:16' | '16:9' | '1:1' | '4:5' | '4:3' | 'custom';
export type ResizeFitMode = 'contain' | 'cover' | 'stretch';

export interface AspectPresetInfo {
  id: Exclude<CanvasAspectPreset, 'custom'>;
  label: string;
  subLabel: string;
  width: number;
  height: number;
}

export const CANVAS_ASPECT_PRESETS: AspectPresetInfo[] = [
  { id: '9:16', label: '9:16 TikTok / Reels', subLabel: '1080×1920', width: 1080, height: 1920 },
  { id: '16:9', label: '16:9 YouTube', subLabel: '1920×1080', width: 1920, height: 1080 },
  { id: '1:1', label: '1:1 Feed Persegi', subLabel: '1080×1080', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5 Portrait IG', subLabel: '1080×1350', width: 1080, height: 1350 },
  { id: '4:3', label: '4:3 Klasik', subLabel: '1440×1080', width: 1440, height: 1080 },
];

export interface XmlResizeOptions {
  targetWidth: number;
  targetHeight: number;
  fitMode: ResizeFitMode;
  /** Horizontal alignment from -1 (left) to 0 (center) to +1 (right) */
  alignX?: number;
  /** Vertical alignment from -1 (top) to 0 (center) to +1 (bottom) */
  alignY?: number;
}

export interface XmlSceneSummary {
  title: string;
  width: number;
  height: number;
  layerCount: number;
  nullCount: number;
}

export interface XmlResizeResult {
  xml: string;
  sourceWidth: number;
  sourceHeight: number;
  targetWidth: number;
  targetHeight: number;
  scaleX: number;
  scaleY: number;
  adjustedElements: number;
  adjustedKeyframes: number;
}

function fmtFloat(n: number): string {
  if (!Number.isFinite(n)) return '0.000000';
  return n.toFixed(6);
}

function getAttr(attrs: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const m = re.exec(attrs);
  if (!m) return null;
  return m[1] ?? m[2] ?? '';
}

function setAttr(attrs: string, name: string, value: string): string {
  const re = new RegExp(`(\\b${name}\\s*=\\s*)(?:"([^"]*)"|'([^']*)')`);
  if (re.test(attrs)) {
    return attrs.replace(re, (_, prefix) => `${prefix}"${value}"`);
  }
  return `${attrs} ${name}="${value}"`;
}

/**
 * Parses source scene width, height, title, and element counts from an Alight Motion XML string.
 */
export function parseXmlSceneSummary(xmlString: string): XmlSceneSummary | null {
  if (!xmlString || !xmlString.includes('<scene')) return null;
  const sceneMatch = /<scene\b((?:[^<>"']|"[^"]*"|'[^']*')*)>/i.exec(xmlString);
  if (!sceneMatch) return null;

  const attrs = sceneMatch[1];
  const width = Number(getAttr(attrs, 'width') ?? getAttr(attrs, 'exportWidth') ?? 0);
  const height = Number(getAttr(attrs, 'height') ?? getAttr(attrs, 'exportHeight') ?? 0);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }

  const title = getAttr(attrs, 'title') ?? 'AM_Scene';
  const layerMatches = xmlString.match(/<(?:shape|text|image|media|embedScene|audio)\b/g);
  const nullMatches = xmlString.match(/<nullobj\b/g);

  return {
    title,
    width,
    height,
    layerCount: layerMatches ? layerMatches.length : 0,
    nullCount: nullMatches ? nullMatches.length : 0,
  };
}

/**
 * Resizes an entire Alight Motion XML scene to a new aspect ratio/resolution while adjusting
 * root & parent-relative <location>, <kf> location tracks, <shape> vec2 size, and leaf <scale>
 * so layer hierarchy and animations stay aligned with zero drift.
 */
export function resizeAlightMotionXml(
  xmlString: string,
  options: XmlResizeOptions
): XmlResizeResult {
  const summary = parseXmlSceneSummary(xmlString);
  if (!summary) {
    throw new Error('XML tidak valid atau tidak memiliki tag <scene width="..." height="...">.');
  }

  const srcW = summary.width;
  const srcH = summary.height;
  const dstW = Math.max(64, Math.min(8192, Math.round(options.targetWidth)));
  const dstH = Math.max(64, Math.min(8192, Math.round(options.targetHeight)));

  let sx = 1;
  let sy = 1;
  if (options.fitMode === 'contain') {
    const s = Math.min(dstW / srcW, dstH / srcH);
    sx = s;
    sy = s;
  } else if (options.fitMode === 'cover') {
    const s = Math.max(dstW / srcW, dstH / srcH);
    sx = s;
    sy = s;
  } else {
    sx = dstW / srcW;
    sy = dstH / srcH;
  }

  const alignX = Math.max(-1, Math.min(1, options.alignX ?? 0));
  const alignY = Math.max(-1, Math.min(1, options.alignY ?? 0));
  const mappedCenterX = dstW / 2 + (alignX * (dstW - srcW * sx)) / 2;
  const mappedCenterY = dstH / 2 + (alignY * (dstH - srcH * sy)) / 2;

  const transformPoint = (x: number, y: number, isParented: boolean): [number, number] => {
    if (isParented) {
      return [x * sx, y * sy];
    }
    return [mappedCenterX + (x - srcW / 2) * sx, mappedCenterY + (y - srcH / 2) * sy];
  };

  let adjustedElements = 0;
  let adjustedKeyframes = 0;

  interface ElementContext {
    tagName: string;
    hasParent: boolean;
    usesVec2Size: boolean;
  }

  const elementStack: ElementContext[] = [];
  const LAYER_TAGS = new Set(['nullobj', 'shape', 'text', 'image', 'media', 'embedScene', 'camera']);

  // Tokenize XML tags while preserving exact whitespace/comments/text nodes (and quoted > inside attributes)
  const tokenRegex =
    /(<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/?[A-Za-z_][\w:.-]*(?:[^<>"']|"[^"]*"|'[^']*')*\/?>)/g;
  const output: string[] = [];
  let lastIndex = 0;
  let insideLocation = false;
  let insideScale = false;
  let sceneDepth = 0;

  const currentLayerCtx = (): ElementContext | null => {
    for (let i = elementStack.length - 1; i >= 0; i--) {
      if (elementStack[i].tagName === 'scene') return null;
      if (LAYER_TAGS.has(elementStack[i].tagName)) return elementStack[i];
    }
    return null;
  };

  const scaleVec3Attr = (val: string, isParented: boolean): string => {
    const parts = val.split(',').map((s) => Number(s.trim()));
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      const [nx, ny] = transformPoint(parts[0], parts[1], isParented);
      const z = parts.length >= 3 && Number.isFinite(parts[2]) ? parts[2] : 0;
      return `${fmtFloat(nx)},${fmtFloat(ny)},${fmtFloat(z)}`;
    }
    return val;
  };

  const scaleVec2MulAttr = (val: string, mx: number, my: number): string => {
    const parts = val.split(',').map((s) => Number(s.trim()));
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      return `${fmtFloat(parts[0] * mx)},${fmtFloat(parts[1] * my)}`;
    }
    return val;
  };

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(xmlString)) !== null) {
    if (match.index > lastIndex) {
      output.push(xmlString.slice(lastIndex, match.index));
    }
    lastIndex = match.index + match[0].length;

    const token = match[0];
    if (token.startsWith('<!--') || token.startsWith('<?')) {
      output.push(token);
      continue;
    }

    if (token.startsWith('</')) {
      const closeName = token.slice(2, -1).trim();
      if (closeName === 'location') insideLocation = false;
      if (closeName === 'scale') insideScale = false;
      if (closeName === 'scene' && sceneDepth > 0) sceneDepth--;
      if (elementStack.length > 0 && elementStack[elementStack.length - 1].tagName === closeName) {
        elementStack.pop();
      }
      output.push(token);
      continue;
    }

    const selfClosing = token.endsWith('/>');
    const inner = token.slice(1, selfClosing ? -2 : -1).replace(/\s+$/, '');
    const spaceIdx = inner.search(/\s/);
    const tagName = spaceIdx === -1 ? inner : inner.slice(0, spaceIdx);
    let attrs = spaceIdx === -1 ? '' : inner.slice(spaceIdx);

    if (tagName === 'scene') {
      const isTopLevelScene = sceneDepth === 0;
      if (!selfClosing) {
        sceneDepth++;
        elementStack.push({ tagName, hasParent: false, usesVec2Size: false });
      }
      if (isTopLevelScene) {
        attrs = setAttr(attrs, 'width', String(dstW));
        attrs = setAttr(attrs, 'height', String(dstH));
        if (getAttr(attrs, 'exportWidth') !== null) {
          attrs = setAttr(attrs, 'exportWidth', String(dstW));
        }
        if (getAttr(attrs, 'exportHeight') !== null) {
          attrs = setAttr(attrs, 'exportHeight', String(dstH));
        }
        output.push(`<scene${attrs}${selfClosing ? ' />' : '>'}`);
      } else {
        output.push(token);
      }
      continue;
    }

    if (sceneDepth > 1) {
      if (!selfClosing) {
        elementStack.push({ tagName, hasParent: false, usesVec2Size: false });
      }
      output.push(token);
      continue;
    }

    if (LAYER_TAGS.has(tagName)) {
      const hasParent = getAttr(attrs, 'parent') !== null;
      const usesVec2Size = tagName === 'shape';
      adjustedElements++;
      if (!selfClosing) {
        elementStack.push({ tagName, hasParent, usesVec2Size });
      }
      output.push(token);
      continue;
    }

    const layerCtx = currentLayerCtx();

    if (tagName === 'location') {
      const val = getAttr(attrs, 'value');
      if (val !== null && layerCtx) {
        attrs = setAttr(attrs, 'value', scaleVec3Attr(val, layerCtx.hasParent));
      }
      if (!selfClosing) insideLocation = true;
      output.push(`<location${attrs}${selfClosing ? ' />' : '>'}`);
      continue;
    }

    if (tagName === 'scale') {
      // Shape sizes scale via <property name="size">; nullobj keeps scale 1,1 so children don't double-scale;
      // non-shape leaf elements (<text>, <image>, <media>, <embedScene>) scale via <scale>.
      const shouldScaleTransform =
        layerCtx !== null && layerCtx.tagName !== 'nullobj' && !layerCtx.usesVec2Size;
      const val = getAttr(attrs, 'value');
      if (val !== null && shouldScaleTransform) {
        attrs = setAttr(attrs, 'value', scaleVec2MulAttr(val, sx, sy));
      }
      if (!selfClosing) insideScale = true;
      output.push(`<scale${attrs}${selfClosing ? ' />' : '>'}`);
      continue;
    }

    if (tagName === 'kf') {
      const v = getAttr(attrs, 'v');
      if (v !== null && layerCtx) {
        if (insideLocation) {
          attrs = setAttr(attrs, 'v', scaleVec3Attr(v, layerCtx.hasParent));
          adjustedKeyframes++;
        } else if (
          insideScale &&
          layerCtx.tagName !== 'nullobj' &&
          !layerCtx.usesVec2Size
        ) {
          attrs = setAttr(attrs, 'v', scaleVec2MulAttr(v, sx, sy));
          adjustedKeyframes++;
        }
      }
      output.push(`<kf${attrs}${selfClosing ? ' />' : '>'}`);
      continue;
    }

    if (tagName === 'property') {
      const propName = getAttr(attrs, 'name');
      const propType = getAttr(attrs, 'type');
      const val = getAttr(attrs, 'value');
      if (
        propName === 'size' &&
        propType === 'vec2' &&
        val !== null &&
        layerCtx?.usesVec2Size
      ) {
        attrs = setAttr(attrs, 'value', scaleVec2MulAttr(val, sx, sy));
        output.push(`<property${attrs}${selfClosing ? ' />' : '>'}`);
        continue;
      }
    }

    if (!selfClosing) {
      elementStack.push({ tagName, hasParent: false, usesVec2Size: false });
    }
    output.push(token);
  }

  if (lastIndex < xmlString.length) {
    output.push(xmlString.slice(lastIndex));
  }

  return {
    xml: output.join(''),
    sourceWidth: srcW,
    sourceHeight: srcH,
    targetWidth: dstW,
    targetHeight: dstH,
    scaleX: sx,
    scaleY: sy,
    adjustedElements,
    adjustedKeyframes,
  };
}
