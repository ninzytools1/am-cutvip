export type CutMode = 'rig80' | 'smartGrid';

export type GridPattern = 'grid' | 'diagonal' | 'voronoi';

export type GroupId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export type EditorTool = 'pan' | 'brush' | 'lasso' | 'cutline';

export interface BoundingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayerMetadata {
  id: number; // 1..N contiguous positive integer matching labelMap
  name: string; // ASCII-safe unique filename stem
  group: GroupId;
  zOrder: number; // 1..N visual stacking order (bottom -> top)
  bbox: BoundingBox;
  pixelCount: number;
  contentHash: string; // FNV-1a 64-bit hex over bbox + cropped RGBA
  visible: boolean;
  color: string; // High-contrast hex mask color
}

export interface SliceProject {
  width: number;
  height: number;
  sourceData: Uint8ClampedArray;
  labelMap: Int32Array;
  layers: LayerMetadata[];
  targetCount: number; // 41..90, default 80
  mode: CutMode;
  gridPattern: GridPattern;
}

export type LayerIssue = 'empty' | 'duplicate';

export interface ValidationReport {
  targetCountOk: boolean;
  actualCount: number;
  targetCount: number;
  uniqueIdsOk: boolean;
  uniqueNamesOk: boolean;
  asciiNamesOk: boolean;
  zeroEmptyOk: boolean;
  emptyCount: number;
  zeroDuplicateContentOk: boolean;
  duplicateContentCount: number;
  zeroPixelLossOk: boolean;
  missingPixels: number;
  overlapPixels: number;
  foregroundPixels: number;
  assignedPixels: number;
  xmlValidOk: boolean;
  xmlErrorMessage: string | null;
  allPassed: boolean;
  perLayerIssues: Record<number, LayerIssue[]>;
}

export type AnimationPreset = 'idle' | 'blink' | 'wind' | 'bounce';

export type XmlAnimationPreset = 'none' | AnimationPreset;

export interface ExportOptions {
  groupByNull: boolean;
  fullCanvasPng: boolean;
  guideVectorPlaceholder: boolean;
  splitExportByGroup: boolean;
  includeIdleAnimation: boolean;
  animationPreset?: XmlAnimationPreset;
  fps: number;
  durationMs: number;
}

export interface ExportProgress {
  phase: 'layers' | 'preview' | 'xml' | 'zip' | 'done';
  current: number;
  total: number;
  message: string;
}
