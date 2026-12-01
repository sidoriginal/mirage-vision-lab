import type { FieldName, MaskFormat, RunOptions, SectionName } from "./types";

export const SECTIONS: { key: SectionName; label: string; hint: string }[] = [
  { key: "scene", label: "Scene", hint: "setting, lighting, surface" },
  { key: "objects", label: "Objects", hint: "boxes, scores, attributes" },
  { key: "regions", label: "Regions", hint: "described entities without boxes" },
  { key: "text", label: "Text", hint: "OCR strings and boxes" },
  { key: "relations", label: "Relations", hint: "subject → predicate → object" },
  { key: "events", label: "Events", hint: "actions in the frame" },
  { key: "reasoning", label: "Reasoning", hint: "short derivation trace" },
];

export const FIELDS: { key: FieldName; label: string }[] = [
  { key: "bbox", label: "Boxes" },
  { key: "score", label: "Scores" },
  { key: "description", label: "Attributes" },
  { key: "position", label: "Position" },
  { key: "mask", label: "Masks" },
];

export const MASK_FORMATS: { key: MaskFormat; label: string; hint: string }[] = [
  { key: "polygons", label: "Polygons", hint: "one path per piece" },
  { key: "largest", label: "Largest", hint: "biggest piece only" },
  { key: "merged", label: "Merged", hint: "all pieces, one outline" },
  { key: "bitmap", label: "Bitmap", hint: "RLE pixel mask" },
];

export const LANGUAGES: { code: string; label: string }[] = [
  { code: "en", label: "English" },
  { code: "de", label: "German" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "it", label: "Italian" },
  { code: "nl", label: "Dutch" },
  { code: "pl", label: "Polish" },
];

export const DEFAULT_OPTIONS: RunOptions = {
  sections: ["scene", "objects", "regions", "text", "relations", "reasoning"],
  fields: ["bbox", "score", "description", "position"],
  maskFormat: "polygons",
  conf: 0.35,
  textConf: 0.3,
  maxObjects: 16,
  maxTextLines: 12,
  language: "en",
  keywords: "",
  maxEdge: 768,
};

export interface Preset {
  id: string;
  label: string;
  hint: string;
  options: Partial<RunOptions>;
}

export const PRESETS: Preset[] = [
  {
    id: "quick",
    label: "Quick scan",
    hint: "fast inventory, 512 px, no masks",
    options: {
      sections: ["scene", "objects", "regions"],
      fields: ["bbox", "score", "description"],
      conf: 0.45,
      maxObjects: 10,
      maxEdge: 512,
    },
  },
  {
    id: "standard",
    label: "Standard",
    hint: "balanced default",
    options: {
      sections: ["scene", "objects", "regions", "text", "relations", "reasoning"],
      fields: ["bbox", "score", "description", "position"],
      conf: 0.35,
      maxObjects: 16,
      maxTextLines: 12,
      maxEdge: 768,
    },
  },
  {
    id: "ocr",
    label: "OCR / Reader",
    hint: "text only, full resolution",
    options: {
      sections: ["text"],
      fields: ["bbox", "score"],
      conf: 0.3,
      textConf: 0.25,
      maxTextLines: 32,
      maxEdge: 1024,
    },
  },
  {
    id: "scene",
    label: "Scene description",
    hint: "prose and relations, cheapest",
    options: {
      sections: ["scene", "relations", "reasoning"],
      fields: ["description", "position"],
      conf: 0.4,
      maxEdge: 512,
    },
  },
  {
    id: "full",
    label: "Full detail",
    hint: "every section plus masks",
    options: {
      sections: ["scene", "objects", "regions", "text", "relations", "events", "reasoning"],
      fields: ["bbox", "score", "description", "position", "mask"],
      maskFormat: "polygons",
      conf: 0.25,
      textConf: 0.25,
      maxObjects: 32,
      maxTextLines: 24,
      maxEdge: 1024,
    },
  },
];

export function applyPreset(current: RunOptions, preset: Preset): RunOptions {
  return { ...current, ...preset.options };
}

/**
 * Maps UI options onto the engine's options JSON. Only keys the 4.0.0 wasm build
 * accepts are sent — an unknown name fails the whole call with
 * "invalid options: sections has an unknown name …".
 */
export function buildEngineOptions(o: RunOptions): Record<string, unknown> {
  const opts: Record<string, unknown> = {
    sections: o.sections,
    fields: o.fields,
    conf: o.conf,
    max_objects: Math.max(1, Math.round(o.maxObjects)),
  };
  if (o.sections.includes("text")) {
    opts.text_conf = o.textConf;
    opts.max_text_lines = Math.max(0, Math.round(o.maxTextLines));
  }
  if (o.fields.includes("mask")) opts.mask_format = o.maskFormat;
  return opts;
}

export function summarizeOptions(o: RunOptions, presetId: string | null): string {
  const bits = [presetId ? PRESETS.find((p) => p.id === presetId)?.label ?? presetId : "Custom"];
  bits.push(o.language.toUpperCase());
  bits.push(`${o.maxEdge} px`);
  bits.push(`conf ${o.conf.toFixed(2)}`);
  if (o.fields.includes("mask")) bits.push(`masks ${o.maskFormat}`);
  return bits.join(" · ");
}

export function matchingPreset(o: RunOptions): string | null {
  outer: for (const p of PRESETS) {
    for (const [k, v] of Object.entries(p.options)) {
      const key = k as keyof RunOptions;
      const a = o[key];
      const b = v as RunOptions[keyof RunOptions];
      if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length || a.some((x, i) => x !== b[i])) continue outer;
      } else if (a !== b) {
        continue outer;
      }
    }
    return p.id;
  }
  return null;
}

export function sanitizeOptions(raw: unknown): RunOptions {
  const fallback = DEFAULT_OPTIONS;
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Partial<RunOptions>;
  const sections = Array.isArray(r.sections)
    ? (r.sections.filter((s): s is SectionName => SECTIONS.some((x) => x.key === s)) as SectionName[])
    : fallback.sections;
  const fields = Array.isArray(r.fields)
    ? (r.fields.filter((f): f is FieldName => FIELDS.some((x) => x.key === f)) as FieldName[])
    : fallback.fields;
  return {
    sections: sections.length ? sections : fallback.sections,
    fields: fields.length ? fields : fallback.fields,
    maskFormat: MASK_FORMATS.some((m) => m.key === r.maskFormat) ? (r.maskFormat as MaskFormat) : fallback.maskFormat,
    conf: typeof r.conf === "number" ? Math.min(1, Math.max(0, r.conf)) : fallback.conf,
    textConf: typeof r.textConf === "number" ? Math.min(1, Math.max(0, r.textConf)) : fallback.textConf,
    maxObjects: typeof r.maxObjects === "number" ? Math.min(64, Math.max(1, Math.round(r.maxObjects))) : fallback.maxObjects,
    maxTextLines:
      typeof r.maxTextLines === "number" ? Math.min(64, Math.max(0, Math.round(r.maxTextLines))) : fallback.maxTextLines,
    language: LANGUAGES.some((l) => l.code === r.language) ? (r.language as string) : fallback.language,
    keywords: typeof r.keywords === "string" ? r.keywords.slice(0, 200) : "",
    maxEdge: [512, 768, 1024].includes(Number(r.maxEdge)) ? Number(r.maxEdge) : fallback.maxEdge,
  };
}
