import { stamp } from "./format";
import { buildEngineOptions, matchingPreset, summarizeOptions } from "./options";
import { drawOverlays } from "./overlay";
import type { HistoryRecord, MirageResult, OverlayState, RunOptions, SourceKind } from "./types";

export interface ExportRecord {
  at: number;
  source: SourceKind;
  options: RunOptions;
  result: MirageResult;
  inputW: number;
  inputH: number;
  ms: number;
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function prose(result: MirageResult): string[] {
  if (typeof result.reasoning !== "string") return [];
  return result.reasoning
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part && !/^lang:\s*\w+$/i.test(part));
}

function sceneLines(result: MirageResult): string[] {
  const scene = result.scene;
  if (!scene || typeof scene !== "object") return [];
  return Object.entries(scene).map(([key, value]) => `- **${key.replace(/_/g, " ")}**: ${String(value)}`);
}

export function exportJson(record: ExportRecord): void {
  const payload = {
    generator: "Mirage Vision Lab",
    engine: "Cactus Mirage 4.0.0 (wasm)",
    createdAt: new Date(record.at).toISOString(),
    source: record.source,
    input: { width: record.inputW, height: record.inputH },
    inferenceMs: Math.round(record.ms),
    optionsSummary: summarizeOptions(record.options, matchingPreset(record.options)),
    options: record.options,
    engineOptions: buildEngineOptions(record.options),
    result: record.result,
  };
  download(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
    `mirage-${stamp(record.at)}.json`,
  );
}

export function exportMarkdown(record: ExportRecord): void {
  const r = record.result;
  const lines: string[] = [
    "# Mirage Vision Lab — result",
    "",
    `- Captured: ${new Date(record.at).toLocaleString()}`,
    `- Source: ${record.source}`,
    `- Input frame: ${record.inputW} × ${record.inputH} px`,
    `- Inference: ${Math.round(record.ms)} ms`,
    `- Options: ${summarizeOptions(record.options, matchingPreset(record.options))}`,
    "",
  ];

  const description = prose(r);
  if (description.length) {
    lines.push("## Description", "", ...description.map((p) => `${p}`), "");
  }

  const scene = sceneLines(r);
  if (scene.length) lines.push("## Scene", "", ...scene, "");

  const objects = r.objects ?? [];
  if (objects.length) {
    lines.push("## Objects", "", "| Object | Score | Position | Attributes | Box (0–1000) |", "| --- | --- | --- | --- | --- |");
    for (const obj of objects) {
      const attrs = obj.description
        ? Object.entries(obj.description)
            .map(([k, v]) => `${k}: ${v}`)
            .join(", ")
        : "";
      const box = Array.isArray(obj.bbox) ? obj.bbox.map((n) => Math.round(n)).join(", ") : "";
      lines.push(
        `| ${obj.name ?? "object"} | ${typeof obj.score === "number" ? obj.score.toFixed(3) : "—"} | ${obj.position ?? ""} | ${attrs} | ${box} |`,
      );
    }
    lines.push("");
  }

  const regions = r.regions ?? [];
  if (regions.length) {
    lines.push("## Regions", "");
    for (const region of regions) {
      const attrs = region.description
        ? Object.entries(region.description)
            .map(([k, v]) => `${k}: ${v}`)
            .join(", ")
        : "";
      lines.push(`- **${region.name ?? "region"}** — ${[region.position, attrs].filter(Boolean).join(" · ")}`);
    }
    lines.push("");
  }

  const text = (r.text ?? []).filter((t) => t.string);
  if (text.length) {
    lines.push("## Text", "");
    for (const t of text) {
      lines.push(`- “${t.string}”${typeof t.score === "number" ? ` — ${t.score.toFixed(3)}` : ""}`);
    }
    lines.push("");
  }

  const relations = r.relations ?? [];
  if (relations.length) {
    const nameFor = (id: number | undefined) => {
      const hit = objects.find((o) => o.id === id) ?? regions.find((o) => o.id === id);
      return hit?.name ?? `#${id ?? "?"}`;
    };
    lines.push("## Relations", "");
    for (const rel of relations) {
      lines.push(`- ${nameFor(rel.subject)} → ${rel.predicate ?? "related to"} → ${nameFor(rel.object)}`);
    }
    lines.push("");
  }

  if (Array.isArray(r.events) && r.events.length) {
    lines.push("## Events", "", ...r.events.map((e) => `- ${typeof e === "string" ? e : JSON.stringify(e)}`), "");
  }

  lines.push("---", "Generated locally with Cactus Mirage. Values are model predictions, not ground truth.");
  download(new Blob([lines.join("\n")], { type: "text/markdown" }), `mirage-${stamp(record.at)}.md`);
}

function csvCell(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

export function exportObjectsCsv(record: ExportRecord): void {
  const rows: string[] = ['"name","score","position","attributes","x1","y1","x2","y2"'];
  const all = [...(record.result.objects ?? []), ...(record.result.regions ?? [])];
  for (const obj of all) {
    const attrs = obj.description
      ? Object.entries(obj.description)
          .map(([k, v]) => `${k}: ${v}`)
          .join(", ")
      : "";
    const box = Array.isArray(obj.bbox) && obj.bbox.length >= 4 ? obj.bbox : [];
    rows.push(
      [
        csvCell(obj.name),
        csvCell(typeof obj.score === "number" ? obj.score.toFixed(3) : ""),
        csvCell(obj.position),
        csvCell(attrs),
        csvCell(box[0] !== undefined ? Math.round(box[0]) : ""),
        csvCell(box[1] !== undefined ? Math.round(box[1]) : ""),
        csvCell(box[2] !== undefined ? Math.round(box[2]) : ""),
        csvCell(box[3] !== undefined ? Math.round(box[3]) : ""),
      ].join(","),
    );
  }
  download(new Blob([rows.join("\r\n")], { type: "text/csv" }), `mirage-objects-${stamp(record.at)}.csv`);
}

export function exportTextTxt(record: ExportRecord): void {
  const lines = (record.result.text ?? []).map((t) => t.string ?? "").filter(Boolean);
  download(
    new Blob([`${lines.join("\n")}\n`], { type: "text/plain" }),
    `mirage-ocr-${stamp(record.at)}.txt`,
  );
}

export type ExportMedia = HTMLImageElement | HTMLVideoElement;

function mediaSize(media: ExportMedia): { width: number; height: number } {
  return media instanceof HTMLVideoElement
    ? { width: media.videoWidth, height: media.videoHeight }
    : { width: media.naturalWidth, height: media.naturalHeight };
}

/** Renders the current frame plus the visible overlays as a PNG. */
export async function exportAnnotatedPng(
  media: ExportMedia,
  record: ExportRecord,
  overlays: OverlayState,
  minScore: number,
): Promise<void> {
  const { width: nw, height: nh } = mediaSize(media);
  if (!nw || !nh) throw new Error("There is no frame to export yet.");

  const scale = Math.min(1, 2048 / Math.max(nw, nh));
  const width = Math.max(1, Math.round(nw * scale));
  const height = Math.max(1, Math.round(nh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser did not give us a 2D canvas.");
  ctx.drawImage(media, 0, 0, width, height);
  drawOverlays(ctx, { width, height }, { result: record.result, state: overlays, minScore, activeObj: -1, mirror: false });

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The PNG could not be encoded.");
  download(blob, `mirage-${stamp(record.at)}.png`);
}

export function exportHistoryJson(runs: HistoryRecord[]): void {
  const payload = {
    generator: "Mirage Vision Lab",
    exportedAt: new Date().toISOString(),
    count: runs.length,
    runs: runs.map((run) => ({
      at: new Date(run.at).toISOString(),
      source: run.source,
      inferenceMs: Math.round(run.ms),
      input: { width: run.inputW, height: run.inputH },
      options: run.options,
      result: run.result,
    })),
  };
  download(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
    `mirage-history-${stamp(Date.now())}.json`,
  );
}
