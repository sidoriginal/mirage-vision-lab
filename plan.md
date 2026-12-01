# plan.md — Mirage Vision Lab

## 1. What we are building
A single-page, fully local web app around Cactus **Mirage** (51.3M params, 21.6 MB 2-bit `.cact`). It describes **photos and a live camera feed** and returns a structured record: scene description, objects with boxes/attributes/masks, OCR text with boxes, relations, reasoning. Nothing is uploaded; no backend, no API key. History and exports are local.

## 2. Verified facts that drive the design
- Cactus ships a **browser build**: `cactus.js` (63 kB) + `cactus.wasm` (1.24 MB) from `Cactus-Compute/cactus → releases/4.0.0/wasm`; `createCactus({wasmBinary})` returns an Emscripten module.
- Calls used: `_cactus_load(ptr,len)`, `_cactus_models()` (bit 4 = vision), `_cactus_describe(rgb,w,h,optionsJson,language,keywords,out,outCap)`, `_cactus_last_error()`. Return = byte count, negative = failure.
- Weights: `Cactus-Compute/mirage/mirage.cact`, 21.6 MB, Apache-2.0.
- Geometry is normalized **0–1000**; masks arrive as flat polygon arrays `[x1,y1,x2,y2,…]`, or an array of polygons when `mask_format: "polygons"`.
- **`cactus_extract` (enum/decision forms) is absent from the 4.0.0 wasm header**, so "pick one of these labels" is unavailable in-browser. Decision forms are out of v1.
- Inference is slow enough to need a **Web Worker** and an adaptive live cadence (measured ~6–10 s per frame at 512 px on this machine; the model card quotes 74–107 ms on phone NPUs, so expect wide variation by hardware).

## 3. Feature set (v1)

**3.1 Sources**
- Upload / drag-drop / paste a photo; bundled sample images.
- Camera: start/stop, front/rear switch, mirror toggle, snapshot → still analysis.
- **Live mode**: auto-run on the newest frame at a chosen cadence (1–10 s or after each result), one job in flight, stale frames dropped, freeze-frame.

**3.2 Options — the real engine knobs**
| Option | Values | Effect |
|---|---|---|
| Sections | scene, objects, text, relations, reasoning | what Mirage returns |
| Fields | bbox, score, description, position, mask | per-object detail |
| Mask format | polygons / outlines | overlay payload |
| `conf` / `text_conf` | 0–1 sliders | engine thresholds |
| `max_objects` / `max_text_lines` | bounded | output size |
| Language | en, de, fr, es, it, nl, pl | description language |
| Keywords | free text | OCR bias |
| Resolution | 512 / 768 / 1024 long edge | speed vs detail |
| Min score (view) | 0–1 | client-side filter, no re-run |

**3.3 Presets** that set the above: Quick scan · Standard · OCR / Reader · Scene description · Full detail.

**3.4 Results & overlays**
Canvas overlay fitted to the media (contain-fit maths); independent toggles for boxes / masks / labels / OCR boxes / spotlight; hover and click link lists ↔ canvas. Scene prose, object list (colour·shape·material + score), OCR list with copy, relations, reasoning, raw JSON, timing/counts.

**3.5 Persistent history (IndexedDB)**
Every run is saved locally: timestamp, source (camera/upload/sample), full result JSON, options snapshot, input dimensions, inference ms, and a small JPEG thumbnail. Kept in an `runs` store, newest first, pruned to **50 runs** and a size budget. Clicking an entry restores the overlay, lists and JSON without re-running the model. Settings: **"Store preview images"** toggle (off = JSON only), **Clear history**, and quota/private-mode errors shown as a non-blocking banner rather than a failure.

**3.6 Exports** — an `Export ▾` menu per result, no dependencies:
- **JSON** — full engine record + options + metadata
- **Markdown report** — scene, objects table, OCR text, relations, reasoning
- **Objects CSV** — name, score, bbox, attributes
- **OCR .txt** — detected strings only
- **Annotated PNG** — the canvas with current overlays at natural resolution
- **History export** — all stored runs as one `.json`; filenames `mirage-YYYYMMDD-HHMMSS.*`

**3.7 Non-goals:** no server, uploads, accounts, server database, video recording, batch processing, fine-tuning, native decision forms, UI translation. History never leaves the browser.

## 4. Architecture
Pure static SPA: **Vite + React + TypeScript**, plain CSS design tokens (no UI kit), Bun as package manager.

```
camera / file → offscreen canvas (downscale) → RGB Uint8Array (transferable)
   → Web Worker { cactus.js + cactus.wasm + mirage.cact } → JSON
   → overlay canvas + panels + IndexedDB history / exports
```

- Worker is plain classic JS at `public/worker/mirage.worker.js` using `importScripts('/engine/cactus.js')` — deliberately outside the bundler, since the Emscripten glue exposes a global `createCactus`.
- Typed protocol (`src/lib/workerProtocol.ts`): `init` (streams download progress), `describe {id, rgb, w, h, options, language, keywords}`, `result` / `error`; single in-flight request, one-slot queue (latest wins).
- Engine-side: 16 MB output buffer allocated once, `_free` per call, `HEAPU8` re-read after every `malloc` (heap growth swaps the buffer).
- `options.ts` presets → engine options JSON; `image.ts` downscale, RGB packing, contain-fit; `history.ts` hand-rolled IndexedDB (no library); `export.ts` Blob/object-URL downloads; `storage.ts` settings in `localStorage`.
- `scripts/fetch-assets.mjs` pulls engine + weights from Hugging Face into `public/`, idempotent, size-checked.

## 5. File layout
```
plan.md
index.html · package.json · vite.config.ts · tsconfig.json
scripts/fetch-assets.mjs
public/engine/{cactus.js,cactus.wasm} · models/mirage.cact · samples/*.jpg
public/worker/mirage.worker.js
src/main.tsx · App.tsx
src/lib/{workerProtocol,mirageClient,image,options,types,history,export,storage,format}.ts
src/components/{CameraStage,OverlayCanvas,SourcePicker,OptionsPanel,PresetPicker,
  ResultsPanel,ObjectList,TextList,HistoryStrip,ExportMenu,StatusBar,ui/*}.tsx
src/styles/{tokens,app}.css
```

## 6. Hosting (only if you ask)
Static deploy to Sites. One constraint: `mirage.cact` is 20.6 MiB, near the per-asset ceiling. Plan A: ship it as an asset; fallback decided at import time: keep the engine self-hosted and fetch weights at runtime with progress + Cache Storage (CORS is open). No auth, DB, R2 or realtime — nothing stored server-side.

## 7. Phases
1. `plan.md`, scaffold, asset fetch.
2. Worker smoke test: load engine + weights, describe a sample, log JSON.
3. App shell + still-image flow with overlay.
4. Camera + live mode.
5. Options panel, presets, overlay toggles.
6. Results panels, JSON, exports, IndexedDB history.
7. Typecheck, build, dev-server preview.

## 8. Verification
- `tsc --noEmit` and `bun run build` pass; dev server answers on 127.0.0.1 and is shown via the preview panel.
- Describe a bundled sample; confirm real output (objects, boxes, OCR), not a mock.
- Confirm the options JSON changes output (e.g. `sections:["objects"]` returns no scene block).
- Reload the page and confirm a run persists in history; click it and confirm the overlay/JSON restore; download one JSON and one PNG.
- **Camera needs your click + permission** in the preview; if the panel can't grant it I'll report that rather than claim live mode works.
- No deploy, no secrets, nothing written outside the app's own IndexedDB.

## 9. Risks
- **`options` JSON schema for the wasm build is undocumented.** Mitigate with a test matrix; if a key is rejected, send only verified keys and filter sections client-side.
- **First load ≈ 23 MB** plus a 16 MB output buffer: progressive UI, immutable caching, warm reuse of the loaded module, fall back to 512 px edge on allocation failure.
- **IndexedDB quota / private mode**: cap at 50 runs, optional thumbnails, degrade to in-memory with a visible notice.
- **Mobile memory limits** (iOS Safari workers): defaults tuned low, masks off in Quick preset.
- **Accuracy**: 2-bit weights, Latin-only OCR, occasional wrong accents — show scores, never imply certainty.
- **Telemetry claim**: the Python package sends anonymous counts; I'll check devtools for outbound calls before saying "nothing leaves the tab".

## 10. Assumptions
- One-time internet access to fetch engine + weights from Hugging Face.
- Modern browser with WebAssembly and `getUserMedia` over localhost.
- English UI copy; the model's 7 languages are output languages only.

## 11. Implementation notes (verified while building)
Probed the shipped 4.0.0 WASM with the bundled stop-sign photo before writing UI code:

- `options` is honored exactly as the Python docs describe. `sections: ["objects"]` returns `{objects}` only; `sections: ["text"], fields: ["bbox","score"]` returns `{text:[{string,bbox,score}]}`; `conf: 0.7` empties `objects`; `max_objects: 3` caps the list.
- Default record keys: `scene`, `objects`, `regions`, `text`, `relations`, `events`, `reasoning`. `regions` are described entities **without** boxes — with a high `conf` they carry the inventory, so the UI shows them rather than appearing empty.
- `mask` is a flat array of points by default, and an array of polygons with `mask_format: "polygons"`. The overlay handles both.
- `mask_format: "bitmap"` returns `{ size, counts }`: `size` is **[height, width]**, the RLE counts walk the grid **column-major**, the first run is background, and the runs sum to exactly width × height. Checked against object boxes (IoU 0.89); assuming row-major put every mask in the wrong place.
- `language` and `keywords` are separate arguments, not part of `options`.
- Nothing is sent to the network during inference; engine + weights are static files.
