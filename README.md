# Mirage Vision Lab

A browser-only vision lab built on [Cactus Mirage](https://huggingface.co/Cactus-Compute/mirage) — a 51.3M-parameter vision-language model that runs in WebAssembly. Point it at a photo, a live camera feed, or a PDF and it returns a structured record: scene description, objects with boxes and masks, OCR text, relations, and reasoning.

Everything runs in the tab. No server, no API key, no uploads. History and exports stay in your browser's own storage.

## What it does

**Vision** — upload, drag-drop or paste a photo, or pick a bundled sample. Results come back as scene prose, an object list with colour/shape/material attributes and confidence, OCR strings with boxes, relations, and reasoning, drawn as overlays on a fitted canvas.

**Camera** — start/stop, front/rear switch, mirror toggle, snapshot to still. Live mode re-runs on the newest frame at a chosen cadence (1–10 s), keeps one inference in flight, and drops stale frames.

**Documents** — open a PDF, run each page through the model, and review page-by-page results. Export the whole document as JSON or Markdown across every page.

**History and exports** — every run is stored locally in IndexedDB (pruned to 50 runs, optional thumbnails) and can be restored without re-running the model. Per result: JSON, Markdown report, objects CSV, OCR text, and an annotated PNG.

## Requirements

- Node **or** [Bun](https://bun.sh). The scripts use Bun; `npm`/`node` work too if you adjust the commands.
- A modern browser with WebAssembly and `getUserMedia` (camera needs `localhost` or HTTPS).
- One-time internet access to download the engine and weights (~23 MB).

## Quick start

```bash
bun install
bun run fetch:assets   # downloads cactus.js, cactus.wasm and mirage.cact into public/
bun run dev            # http://127.0.0.1:5173
```

`fetch:assets` is idempotent: files of a plausible size are left alone, so it is safe to re-run.

## Scripts

| Command | Does |
|---|---|
| `bun run dev` | Dev server on `127.0.0.1:5173` |
| `bun run build` | Typecheck, then build to `dist/` |
| `bun run preview` | Serve the built `dist/` on `127.0.0.1:4173` |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run fetch:assets` | Fetch engine + weights + sample image into `public/` |

## Model and assets

The 21.6 MB 2-bit `.cact` archive and the ~1.3 MB WASM engine are **not committed** — they are fetched from Hugging Face by `scripts/fetch-assets.mjs` and are listed in `.gitignore`. This keeps the repository small; a fresh clone must run `bun run fetch:assets` before it will work.

Weights: `Cactus-Compute/mirage` (Apache-2.0). Engine: `Cactus-Compute/cactus`, release `4.0.0/wasm`.

Mirage is a quantised 2-bit model, so treat output as a draft: scores are shown for a reason, Latin script OCR only, and small print occasionally misreads (currency symbols and digits are the usual casualties).

## How it works

```
photo / camera / PDF page
  → canvas downscale → RGB Uint8Array (transferable)
  → Web Worker { cactus.js + cactus.wasm + mirage.cact }
  → structured JSON
  → overlay canvas + result panels + IndexedDB history / exports
```

- The engine runs in a plain Web Worker at `public/worker/mirage.worker.js`, outside the bundler, because the Emscripten glue exposes a global `createCactus`. The worker is kept alive across view switches so the weights load once.
- Inference is CPU-bound and slow: measured **4.6–9.6 s per frame** at 512–1024 px on a desktop here, and ~5.5 s for a 768 px camera frame. The model card quotes 74–107 ms on phone NPUs; expect wide variation by hardware.
- Geometry is normalised 0–1000. Masks arrive either as a flat point array or an array of polygons (`mask_format: "polygons"`); both are handled.
- `cactus_extract` is absent from the 4.0.0 WASM header, so "choose one of these labels" decision forms are not available in the browser.

## Layout

```
index.html · package.json · vite.config.ts · tsconfig.json
scripts/fetch-assets.mjs
public/worker/mirage.worker.js
public/samples/*.jpg
src/App.tsx · src/main.tsx
src/lib/       workerProtocol, mirageClient, image, options, types,
               history, export, storage, camera, pdf, docLayout, docExport
src/components/ CameraStage, OverlayCanvas, SourcePicker, OptionsPanel,
               PresetPicker, ResultsPanel, ObjectList, TextList,
               HistoryStrip, ExportMenu, StatusBar, DocumentLab, ui/
src/styles/    tokens.css, app.css, docs.css
```

Stack: Vite + React + TypeScript, plain CSS with design tokens, no UI kit, no runtime dependencies beyond `react` and `pdfjs-dist`.

## Deploying

Any static host works. On Vercel, set the build command to fetch the assets first, since they are not in the repository:

```
Build command:  bun run fetch:assets && bun run build
Output dir:     dist
```

## Privacy

No analytics, no telemetry, no network calls during inference — engine and weights are static files served with the app. Photos, camera frames, PDFs and run history never leave the browser.

## License

Application code is released under the [MIT License](LICENSE).

Model weights and engine are Apache-2.0, © Cactus Compute.
