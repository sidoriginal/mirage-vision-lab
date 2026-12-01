import type { MirageMask, MirageObject, MirageResult, OverlayState } from "./types";

export const PALETTE = [
  "#f5b544",
  "#4fd1c5",
  "#7aa2ff",
  "#ff8fab",
  "#c084fc",
  "#a3e635",
  "#fb923c",
  "#38bdf8",
  "#f472b6",
  "#facc15",
];

export function colorFor(i: number): string {
  return PALETTE[((i % PALETTE.length) + PALETTE.length) % PALETTE.length];
}

function isBitmapMask(mask: unknown): mask is MirageMask {
  return (
    !!mask &&
    typeof mask === "object" &&
    !Array.isArray(mask) &&
    Array.isArray((mask as MirageMask).counts) &&
    Array.isArray((mask as MirageMask).size)
  );
}

/** Flat point list or array of point lists → array of polygons. */
export function polygonsOf(mask: MirageObject["mask"]): number[][] {
  if (!mask || isBitmapMask(mask)) return [];
  if (Array.isArray(mask) && Array.isArray(mask[0])) return mask as number[][];
  return [mask as number[]];
}

export function hasMask(obj: MirageObject): boolean {
  const m = obj.mask;
  if (!m) return false;
  if (isBitmapMask(m)) return m.counts.length > 0;
  return Array.isArray(m) && m.length >= 6;
}

export function objectBits(obj: MirageObject): string[] {
  const bits: string[] = [];
  if (obj.position) bits.push(String(obj.position));
  const d = obj.description;
  if (d && typeof d === "object") {
    for (const key of ["color", "shape", "state", "material", "text"]) {
      const v = d[key];
      if (typeof v === "string" || typeof v === "number") bits.push(String(v));
    }
  }
  return bits;
}

const bitmapCache = new WeakMap<MirageMask, HTMLCanvasElement>();

/**
 * Decodes the RLE bitmap mask.
 *
 * Verified against object boxes on the shipped model: `size` is [height, width],
 * the runs walk the grid column-major (x = i / height), and the first run is
 * background. Runs always sum to exactly width × height.
 */
function bitmapCanvas(mask: MirageMask, color: string): HTMLCanvasElement | null {
  const cached = bitmapCache.get(mask);
  if (cached) return cached;
  const [h, w] = mask.size;
  if (!w || !h) return null;

  const rgb = hexToRgb(color);
  const data = new Uint8ClampedArray(w * h * 4);
  let at = 0;
  let on = false;
  for (const run of mask.counts) {
    const end = Math.min(w * h, at + Math.max(0, run));
    if (on) {
      for (let i = at; i < end; i++) {
        const x = Math.floor(i / h);
        const y = i % h;
        const p = (y * w + x) * 4;
        data[p] = rgb[0];
        data[p + 1] = rgb[1];
        data[p + 2] = rgb[2];
        data[p + 3] = 255;
      }
    }
    at = end;
    on = !on;
  }

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.putImageData(new ImageData(data, w, h), 0, 0);
  bitmapCache.set(mask, canvas);
  return canvas;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function bboxToPx(bbox: number[], width: number, height: number, mirror: boolean): Box | null {
  if (!Array.isArray(bbox) || bbox.length < 4) return null;
  const nx1 = mirror ? 1 - bbox[2] / 1000 : bbox[0] / 1000;
  const nx2 = mirror ? 1 - bbox[0] / 1000 : bbox[2] / 1000;
  const left = Math.min(nx1, nx2) * width;
  const right = Math.max(nx1, nx2) * width;
  const top = Math.min(bbox[1], bbox[3]) * (height / 1000);
  const bottom = Math.max(bbox[1], bbox[3]) * (height / 1000);
  return { left, top, right, bottom };
}

function maskPath(
  ctx: CanvasRenderingContext2D,
  obj: MirageObject,
  width: number,
  height: number,
  mirror: boolean,
): boolean {
  const polys = polygonsOf(obj.mask).filter((p) => p.length >= 6);
  if (!polys.length) return false;
  const toX = (v: number) => (mirror ? 1 - v / 1000 : v / 1000) * width;
  const toY = (v: number) => (v / 1000) * height;
  ctx.beginPath();
  for (const poly of polys) {
    for (let k = 0; k + 1 < poly.length; k += 2) {
      const x = toX(poly[k]);
      const y = toY(poly[k + 1]);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  return true;
}

function drawBitmap(
  ctx: CanvasRenderingContext2D,
  mask: MirageMask,
  width: number,
  height: number,
  mirror: boolean,
  color: string,
  alpha: number,
): boolean {
  const src = bitmapCanvas(mask, color);
  if (!src) return false;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(src, 0, 0, width, height);
  ctx.restore();
  return true;
}

export interface DrawArgs {
  result: MirageResult | null;
  state: OverlayState;
  minScore: number;
  activeObj: number;
  activeText?: number;
  mirror: boolean;
}

/**
 * Draws the whole overlay into a context already scaled to `width`×`height` CSS pixels.
 * Shared by the live canvas and the annotated-PNG export.
 */
export function drawOverlays(
  ctx: CanvasRenderingContext2D,
  size: { width: number; height: number },
  { result, state, minScore, activeObj, activeText = -1, mirror }: DrawArgs,
): void {
  const { width, height } = size;
  ctx.clearRect(0, 0, width, height);
  if (!result) return;

  const entries = (result.objects ?? [])
    .map((obj, index) => ({ obj, index }))
    .filter(({ obj }) => typeof obj.score !== "number" || obj.score >= minScore);
  const active = entries.find((e) => e.index === activeObj) ?? null;

  // Spotlight: dim everything, punch out the active mask.
  if (state.spotlight && active && hasMask(active.obj)) {
    const color = colorFor(active.index);
    ctx.save();
    ctx.fillStyle = "rgba(5,8,13,0.66)";
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "destination-out";
    const drawn =
      active.obj.mask && isBitmapMask(active.obj.mask)
        ? drawBitmap(ctx, active.obj.mask, width, height, mirror, color, 1)
        : maskPath(ctx, active.obj, width, height, mirror);
    if (drawn) ctx.fill();
    ctx.restore();
  }

  if (state.masks) {
    for (const { obj, index } of entries) {
      if (!hasMask(obj)) continue;
      const color = colorFor(index);
      const isActive = index === activeObj;
      const alpha = activeObj >= 0 && !isActive ? 0.22 : isActive ? 0.42 : 0.3;
      if (obj.mask && isBitmapMask(obj.mask)) {
        drawBitmap(ctx, obj.mask, width, height, mirror, color, alpha);
        continue;
      }
      ctx.save();
      if (maskPath(ctx, obj, width, height, mirror)) {
        ctx.fillStyle = rgba(color, alpha);
        ctx.fill();
        ctx.strokeStyle = rgba(color, 0.9);
        ctx.lineWidth = isActive ? Math.max(2.5, width / 200) : Math.max(1.2, width / 420);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  const fontSize = Math.max(11, Math.round(width / 48));
  ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textBaseline = "top";

  if (state.boxes || state.labels) {
    for (const { obj, index } of entries) {
      const box = bboxToPx(obj.bbox ?? [], width, height, mirror);
      if (!box) continue;
      const color = colorFor(index);
      const isActive = index === activeObj;
      ctx.save();
      if (activeObj >= 0 && !isActive) ctx.globalAlpha = 0.35;

      if (state.boxes) {
        ctx.strokeStyle = color;
        ctx.lineWidth = isActive ? Math.max(2.5, width / 160) : Math.max(1.5, width / 300);
        ctx.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
      }

      if (state.labels || isActive) {
        const score = typeof obj.score === "number" ? ` ${obj.score.toFixed(2)}` : "";
        const label = `${obj.name ?? "object"}${score}`;
        const pad = Math.round(fontSize * 0.34);
        const textW = ctx.measureText(label).width;
        const boxH = fontSize + pad * 2;
        let y = box.top - boxH - 2;
        if (y < 0) y = box.top + 2;
        ctx.fillStyle = color;
        ctx.fillRect(box.left, y, textW + pad * 2, boxH);
        ctx.fillStyle = "#0a0c10";
        ctx.fillText(label, box.left + pad, y + pad);
      }
      ctx.restore();
    }
  }

  if (state.text) {
    const texts = (result.text ?? [])
      .map((t, index) => ({ t, index }))
      .filter(({ t }) => typeof t.score !== "number" || t.score >= minScore);
    ctx.setLineDash([5, 4]);
    for (const { t, index } of texts) {
      const box = bboxToPx(t.bbox ?? [], width, height, mirror);
      if (!box) continue;
      const isActive = index === activeText;
      ctx.strokeStyle = isActive ? "#f5b544" : "#ffffff";
      ctx.lineWidth = isActive ? Math.max(2.5, width / 200) : Math.max(1.2, width / 380);
      ctx.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
      if (state.labels && t.string) {
        const label = `“${t.string}”`;
        const pad = Math.round(fontSize * 0.28);
        const textW = Math.min(ctx.measureText(label).width, width - box.left - 4);
        const boxH = fontSize + pad * 2;
        let y = box.bottom + 2;
        if (y + boxH > height) y = box.top - boxH - 2;
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.fillRect(box.left, y, textW + pad * 2, boxH);
        ctx.fillStyle = "#11151b";
        ctx.fillText(label, box.left + pad, y + pad);
        ctx.setLineDash([5, 4]);
      }
    }
    ctx.setLineDash([]);
  }
}
