import { useEffect, useRef, useState } from "react";
import { drawOverlays } from "../lib/overlay";
import type { MirageResult, OverlayState } from "../lib/types";

interface Props {
  result: MirageResult | null;
  overlays: OverlayState;
  minScore: number;
  activeObj: number;
  activeText: number;
  mirror: boolean;
  onHover: (index: number) => void;
  onPick: (index: number) => void;
}

export function OverlayCanvas({
  result,
  overlays,
  minScore,
  activeObj,
  activeText,
  mirror,
  onHover,
  onPick,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setSize({ width: rect.width, height: rect.height });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (size.width < 2 || size.height < 2) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawOverlays(
      ctx,
      { width: size.width, height: size.height },
      { result, state: overlays, minScore, activeObj, activeText, mirror },
    );
  }, [size, result, overlays, minScore, activeObj, activeText, mirror]);

  function objectAt(event: { clientX: number; clientY: number; currentTarget: HTMLCanvasElement }): number {
    if (!result?.objects?.length) return -1;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return -1;
    let nx = ((event.clientX - rect.left) / rect.width) * 1000;
    if (mirror) nx = 1000 - nx;
    const ny = ((event.clientY - rect.top) / rect.height) * 1000;

    let best = -1;
    let bestArea = Number.POSITIVE_INFINITY;
    result.objects.forEach((object, index) => {
      if (typeof object.score === "number" && object.score < minScore) return;
      const box = object.bbox;
      if (!Array.isArray(box) || box.length < 4) return;
      if (nx < box[0] || nx > box[2] || ny < box[1] || ny > box[3]) return;
      const area = (box[2] - box[0]) * (box[3] - box[1]);
      if (area < bestArea) {
        bestArea = area;
        best = index;
      }
    });
    return best;
  }

  return (
    <canvas
      ref={canvasRef}
      className="overlay-canvas"
      onPointerMove={(event) => {
        const index = objectAt(event);
        event.currentTarget.style.cursor = index >= 0 ? "pointer" : "default";
        onHover(index);
      }}
      onPointerLeave={() => onHover(-1)}
      onClick={(event) => {
        const index = objectAt(event);
        onPick(index >= 0 ? index : -1);
      }}
    />
  );
}
