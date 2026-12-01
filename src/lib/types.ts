export type SourceKind = "sample" | "upload" | "camera" | "history";

export type MaskFormat = "polygons" | "largest" | "merged" | "bitmap";

/** Section names accepted by the 4.0.0 wasm build. "masks" is NOT valid — masks come from `fields`. */
export type SectionName =
  | "scene"
  | "objects"
  | "regions"
  | "text"
  | "relations"
  | "events"
  | "reasoning";

export type FieldName = "bbox" | "score" | "description" | "position" | "mask";

/** RLE bitmask returned when mask_format is "bitmap". Counts start with a zero run. */
export interface MirageMask {
  size: [number, number];
  counts: number[];
}

export interface MirageObject {
  id?: number;
  name?: string;
  bbox?: number[];
  score?: number;
  mask?: number[] | number[][] | MirageMask;
  position?: string;
  description?: Record<string, string | number>;
  count?: string | number;
  [key: string]: unknown;
}

export interface MirageText {
  string?: string;
  bbox?: number[];
  score?: number;
  [key: string]: unknown;
}

export interface MirageRelation {
  subject?: number;
  predicate?: string;
  object?: number;
  [key: string]: unknown;
}

export interface MirageResult {
  scene?: Record<string, unknown>;
  objects?: MirageObject[];
  regions?: MirageObject[];
  text?: MirageText[];
  relations?: MirageRelation[];
  events?: unknown[];
  reasoning?: string;
  [key: string]: unknown;
}

export interface RunOptions {
  sections: SectionName[];
  fields: FieldName[];
  maskFormat: MaskFormat;
  conf: number;
  textConf: number;
  maxObjects: number;
  maxTextLines: number;
  language: string;
  keywords: string;
  maxEdge: number;
}

export interface OverlayState {
  boxes: boolean;
  masks: boolean;
  labels: boolean;
  text: boolean;
  spotlight: boolean;
}

export interface Frame {
  rgb: Uint8Array;
  width: number;
  height: number;
}

export interface RunMeta {
  ms: number;
  width: number;
  height: number;
  at: number;
  source: SourceKind;
}

export interface HistoryRecord {
  id?: number;
  at: number;
  source: SourceKind;
  options: RunOptions;
  result: MirageResult;
  inputW: number;
  inputH: number;
  ms: number;
  thumb?: Blob | null;
}

export interface Settings {
  storePreviews: boolean;
  options: RunOptions;
  overlays: OverlayState;
  cadence: number;
}
