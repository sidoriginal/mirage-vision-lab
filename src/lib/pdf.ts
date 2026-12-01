import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// The worker is a separate file, so pin it to the library version: without this
// a browser can keep serving a worker from an older pdfjs-dist after an upgrade.
pdfjs.GlobalWorkerOptions.workerSrc = `${workerUrl}${workerUrl.includes("?") ? "&" : "?"}v=${pdfjs.version}`;

/** A single text run lifted out of the PDF text layer, in points. */
export interface TextRun {
  text: string;
  /** left edge */
  x: number;
  /** top edge (PDF space is bottom-up, so this is already flipped) */
  y: number;
  width: number;
  height: number;
}

export interface PdfPage {
  pageNumber: number;
  /** page size in points */
  width: number;
  height: number;
  runs: TextRun[];
}

export interface PdfDoc {
  pageCount: number;
  page: (pageNumber: number) => Promise<PdfPage>;
  render: (pageNumber: number, canvas: HTMLCanvasElement, scale: number) => Promise<void>;
  destroy: () => Promise<void>;
}

interface RawItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

/**
 * Opens a PDF and exposes its embedded text layer. No OCR: a scanned page
 * simply comes back with zero runs, which the UI reports instead of guessing.
 */
export async function openPdf(file: File): Promise<PdfDoc> {
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;

  const page = async (pageNumber: number): Promise<PdfPage> => {
    if (pageNumber < 1 || pageNumber > doc.numPages) {
      throw new Error(`This PDF has ${doc.numPages} page(s) — there is no page ${pageNumber}.`);
    }
    const proxy = await doc.getPage(pageNumber);
    const viewport = proxy.getViewport({ scale: 1 });
    const content = await proxy.getTextContent();
    const runs: TextRun[] = [];
    const seen = new Set<string>();

    for (const raw of content.items as unknown as RawItem[]) {
      const text = raw.str;
      if (typeof text !== "string" || !text.trim()) continue;
      const t = raw.transform;
      if (!Array.isArray(t) || t.length < 6) continue;
      // Rotated or skewed glyph runs have no meaningful baseline for a table.
      if (Math.abs(t[1]) > 0.5 || Math.abs(t[2]) > 0.5) continue;

      const height = Math.abs(raw.height ?? 0) || 10;
      const width = Math.abs(raw.width ?? 0) || Math.max(1, text.length * height * 0.5);
      const run: TextRun = {
        text,
        x: t[4],
        y: viewport.height - t[5] - height,
        width,
        height,
      };
      // pdf.js repeats some runs across content streams; keep one of each.
      const key = `${run.text}|${run.x.toFixed(1)}|${run.y.toFixed(1)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      runs.push(run);
    }

    return { pageNumber, width: viewport.width, height: viewport.height, runs };
  };

  return {
    pageCount: doc.numPages,
    page,
    async render(pageNumber, canvas, scale) {
      const proxy = await doc.getPage(pageNumber);
      const viewport = proxy.getViewport({ scale });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser did not give us a 2D canvas.");
      await proxy.render({ canvasContext: context, viewport }).promise;
    },
    async destroy() {
      await task.destroy();
    },
  };
}
