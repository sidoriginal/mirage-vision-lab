import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { CameraStage } from "./components/CameraStage";
import { HistoryStrip } from "./components/HistoryStrip";
import { OptionsPanel } from "./components/OptionsPanel";
import { PresetPicker } from "./components/PresetPicker";
import { ResultsPanel, type ExportKind } from "./components/ResultsPanel";
import { SAMPLES, SourcePicker, type Sample, type SourceTab } from "./components/SourcePicker";
import { StatusBar } from "./components/StatusBar";
import { Panel, Segment, Switch } from "./components/ui/controls";
import { useCamera } from "./lib/camera";
import {
  exportAnnotatedPng,
  exportHistoryJson,
  exportJson,
  exportMarkdown,
  exportObjectsCsv,
  exportTextTxt,
} from "./lib/export";
import { describeError } from "./lib/format";
import { clearRuns, listRuns, saveRun } from "./lib/history";
import { frameFromMedia, loadImageFile, mediaReady, thumbnailOf } from "./lib/image";
import { MirageClient, type EnginePhase, type EngineProgress } from "./lib/mirageClient";
import { applyPreset, buildEngineOptions, matchingPreset, DEFAULT_OPTIONS } from "./lib/options";
import { DEFAULT_OVERLAYS } from "./lib/overlayDefaults";
import { loadSettings, saveSettings } from "./lib/storage";
import type { HistoryRecord, MirageResult, OverlayState, RunMeta, RunOptions, SourceKind } from "./lib/types";

const DocumentLab = lazy(() => import("./components/DocumentLab"));
const SAVED = loadSettings();
type RunOutcome = "done" | "failed" | "skipped";

export default function App() {
  const [options, setOptions] = useState<RunOptions>(() => SAVED?.options ?? DEFAULT_OPTIONS);
  const [overlays, setOverlays] = useState<OverlayState>(() => SAVED?.overlays ?? DEFAULT_OVERLAYS);
  const [storePreviews, setStorePreviews] = useState(() => SAVED?.storePreviews ?? true);
  const [cadence, setCadence] = useState(() => SAVED?.cadence ?? 3);
  const [minScore, setMinScore] = useState(0);
  const [view, setView] = useState<"vision" | "documents">("vision");
  const [docsMounted, setDocsMounted] = useState(false);

  const [tab, setTab] = useState<SourceTab>("sample");
  const [activeSample, setActiveSample] = useState<string | null>(null);
  const [image, setImage] = useState<{ url: string; name: string; source: SourceKind } | null>(null);
  const [aspect, setAspect] = useState<number | null>(null);
  const [mirror, setMirror] = useState(true);
  const [live, setLive] = useState(false);

  const [result, setResult] = useState<MirageResult | null>(null);
  const [meta, setMeta] = useState<RunMeta | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);

  const [hoverObj, setHoverObj] = useState(-1);
  const [pinnedObj, setPinnedObj] = useState(-1);
  const [hoverText, setHoverText] = useState(-1);

  const [engine, setEngine] = useState<{
    phase: EnginePhase;
    message: string | null;
    progress: EngineProgress | null;
  }>({ phase: "idle", message: null, progress: null });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const clientRef = useRef<MirageClient | null>(null);
  const runningRef = useRef(false);
  const ownedUrlRef = useRef<string | null>(null);

  const {
    status: cameraStatus,
    error: cameraError,
    stream: cameraStream,
    facing,
    start: startStream,
    stop: stopStream,
    switchFacing,
  } = useCamera();

  const cameraVisible = cameraStatus === "live" || cameraStatus === "starting";
  const mode: "image" | "camera" | "empty" = cameraVisible ? "camera" : image ? "image" : "empty";
  const activeObj = hoverObj >= 0 ? hoverObj : pinnedObj;
  const preset = matchingPreset(options);

  const adoptOwnedUrl = useCallback((url: string | null) => {
    if (ownedUrlRef.current && ownedUrlRef.current !== url) URL.revokeObjectURL(ownedUrlRef.current);
    ownedUrlRef.current = url;
  }, []);

  const getClient = useCallback(() => {
    if (!clientRef.current) {
      clientRef.current = new MirageClient({
        onProgress: (progress) => setEngine((prev) => ({ ...prev, phase: "loading", progress })),
        onPhase: (phase, message) =>
          setEngine((prev) => ({
            phase,
            message: message ?? null,
            progress: phase === "ready" ? null : prev.progress,
          })),
      });
    }
    return clientRef.current;
  }, []);

  // The engine outlives the view switch: disposing it there would re-read the
  // weights every time someone looks at a PDF and comes back.
  useEffect(() => {
    void getClient()
      .init()
      .catch(() => {
        /* surfaced through onPhase */
      });
  }, [getClient]);

  useEffect(() => {
    return () => {
      clientRef.current?.dispose();
      clientRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (ownedUrlRef.current) URL.revokeObjectURL(ownedUrlRef.current);
    };
  }, []);

  useEffect(() => {
    if (mode !== "camera") return;
    const video = videoRef.current;
    if (!video) return;
    if (!cameraStream) {
      video.srcObject = null;
      return;
    }
    video.srcObject = cameraStream;
    void video.play().catch(() => {
      /* autoplay can be refused; the frame is still usable */
    });
    return () => {
      video.srcObject = null;
    };
  }, [cameraStream, mode]);

  useEffect(() => {
    setMirror(facing === "user");
  }, [facing]);

  useEffect(() => {
    saveSettings({ storePreviews, options, overlays, cadence });
  }, [storePreviews, options, overlays, cadence]);

  // Mounted on first visit, then kept alive so an opened PDF survives a switch.
  useEffect(() => {
    if (view === "documents") setDocsMounted(true);
  }, [view]);

  useEffect(() => {
    listRuns()
      .then(setHistory)
      .catch((error) => setBanner(describeError(error)));
  }, []);

  const capture = useCallback((): { media: HTMLImageElement | HTMLVideoElement; source: SourceKind } | null => {
    if (cameraVisible) {
      const video = videoRef.current;
      if (mediaReady(video)) return { media: video, source: "camera" };
      return null;
    }
    const img = imgRef.current;
    if (image && mediaReady(img)) return { media: img, source: image.source };
    return null;
  }, [cameraVisible, image]);

  const runOnce = useCallback(async (): Promise<RunOutcome> => {
    if (runningRef.current) return "skipped";
    const shot = capture();
    if (!shot) {
      setRunError("Pick a photo or start the camera first.");
      return "failed";
    }

    runningRef.current = true;
    setRunning(true);
    setRunError(null);
    const at = Date.now();

    try {
      const frame = frameFromMedia(shot.media, options.maxEdge);
      const { width, height } = frame;
      const { result: next, ms } = await getClient().describe(
        frame,
        buildEngineOptions(options),
        options.language || null,
        options.keywords.trim() || null,
      );

      setResult(next);
      setMeta({ ms, width, height, at, source: shot.source });
      setHoverObj(-1);
      setPinnedObj(-1);
      setHoverText(-1);

      try {
        const thumb = storePreviews ? await thumbnailOf(shot.media) : null;
        await saveRun({
          at,
          source: shot.source,
          options,
          result: next,
          inputW: width,
          inputH: height,
          ms,
          thumb,
        });
        setHistory(await listRuns());
      } catch (historyError) {
        setBanner(`${describeError(historyError)} This run will not be remembered.`);
      }
      return "done";
    } catch (error) {
      setRunError(describeError(error));
      return "failed";
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }, [capture, getClient, options, storePreviews]);

  const runRef = useRef(runOnce);
  useEffect(() => {
    runRef.current = runOnce;
  }, [runOnce]);

  useEffect(() => {
    if (!live || mode !== "camera") return;
    let cancelled = false;
    let timer = 0;

    const tick = async () => {
      if (cancelled) return;
      const outcome = await runRef.current();
      if (cancelled) return;
      if (outcome === "failed") {
        setLive(false);
        return;
      }
      timer = window.setTimeout(tick, outcome === "skipped" ? 800 : cadence * 1000);
    };

    timer = window.setTimeout(tick, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [live, mode, cadence]);

  const pickSample = useCallback(
    (sample: Sample) => {
      setLive(false);
      stopStream();
      adoptOwnedUrl(null);
      setTab("sample");
      setActiveSample(sample.id);
      setImage({
        url: `${import.meta.env.BASE_URL}${sample.file}`,
        name: sample.label,
        source: "sample",
      });
      setAspect(null);
      setResult(null);
      setMeta(null);
      setPinnedObj(-1);
      setRunError(null);
    },
    [adoptOwnedUrl, stopStream],
  );

  const acceptFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith("image/")) {
        setRunError("That file is not an image.");
        return;
      }
      try {
        const loaded = await loadImageFile(file);
        stopStream();
        setLive(false);
        adoptOwnedUrl(loaded.url);
        setImage({ url: loaded.url, name: file.name, source: "upload" });
        setAspect(loaded.width > 1 && loaded.height > 1 ? loaded.width / loaded.height : null);
        setTab("upload");
        setActiveSample(null);
        setResult(null);
        setMeta(null);
        setPinnedObj(-1);
        setRunError(null);
      } catch (error) {
        setRunError(describeError(error));
      }
    },
    [adoptOwnedUrl, stopStream],
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const item = Array.from(event.clipboardData?.items ?? []).find((entry) =>
        entry.type.startsWith("image/"),
      );
      const file = item?.getAsFile();
      if (file) {
        event.preventDefault();
        void acceptFile(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [acceptFile]);

  const startCamera = useCallback(() => {
    setTab("camera");
    setLive(false);
    adoptOwnedUrl(null);
    setImage(null);
    setResult(null);
    setMeta(null);
    setAspect(null);
    setPinnedObj(-1);
    setRunError(null);
    void startStream(facing);
  }, [adoptOwnedUrl, facing, startStream]);

  const stopCamera = useCallback(() => {
    setLive(false);
    stopStream();
    setResult(null);
    setMeta(null);
  }, [stopStream]);

  const restore = useCallback(
    (run: HistoryRecord) => {
      setLive(false);
      setOptions(run.options);
      setResult(run.result);
      setMeta({ ms: run.ms, width: run.inputW, height: run.inputH, at: run.at, source: run.source });
      setHoverObj(-1);
      setPinnedObj(-1);
      setHoverText(-1);
      setRunError(null);
      if (run.thumb) {
        const url = URL.createObjectURL(run.thumb);
        adoptOwnedUrl(url);
        setImage({ url, name: `Restored · ${new Date(run.at).toLocaleTimeString()}`, source: "history" });
        setAspect(null);
        setBanner("Restored from history. The background is the stored preview, so the overlay is approximate.");
      } else {
        setBanner("This run has no stored preview, so only its lists and JSON were restored.");
      }
    },
    [adoptOwnedUrl],
  );

  const clearHistory = useCallback(async () => {
    try {
      await clearRuns();
      setHistory([]);
    } catch (error) {
      setBanner(describeError(error));
    }
  }, []);

  const exportAs = useCallback(
    async (kind: ExportKind) => {
      if (!result || !meta) return;
      const record = {
        at: meta.at,
        source: meta.source,
        options,
        result,
        inputW: meta.width,
        inputH: meta.height,
        ms: meta.ms,
      };
      try {
        if (kind === "json") exportJson(record);
        else if (kind === "md") exportMarkdown(record);
        else if (kind === "csv") exportObjectsCsv(record);
        else if (kind === "txt") exportTextTxt(record);
        else {
          const shot = capture();
          if (!shot) throw new Error("There is no frame to render.");
          await exportAnnotatedPng(shot.media, record, overlays, minScore);
        }
      } catch (error) {
        setRunError(describeError(error));
      }
    },
    [capture, meta, minScore, options, overlays, result],
  );

  const patchOptions = useCallback((patch: Partial<RunOptions>) => {
    setOptions((current) => ({ ...current, ...patch }));
  }, []);

  const patchOverlays = useCallback((patch: Partial<OverlayState>) => {
    setOverlays((current) => ({ ...current, ...patch }));
  }, []);

  const canRun = mode !== "empty" && engine.phase !== "error";

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ◍
          </span>
          <div>
            <h1>Mirage Vision Lab</h1>
            <p>Scene, objects, text and masks from Cactus Mirage 4.0.0</p>
          </div>
        </div>
        <div className="top-right">
          <Segment
            label="Workspace"
            value={view}
            onChange={setView}
            options={[
              { value: "vision", label: "Vision" },
              { value: "documents", label: "Documents" },
            ]}
          />
          <span className="pill pill-quiet">on-device · nothing uploaded</span>
        </div>
      </header>

      {banner ? (
        <div className="banner" role="status">
          <span>{banner}</span>
          <button type="button" className="btn btn-ghost" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <div className={view === "vision" ? "layout" : "layout is-hidden"}>
        <aside className="sidebar">
          <Panel title="Presets" caption="A shape to start from, then tune.">
            <PresetPicker
              active={preset}
              onPick={(chosen) => setOptions((current) => applyPreset(current, chosen))}
            />
          </Panel>

          <Panel title="Options" caption="Each control maps onto an engine option.">
            <OptionsPanel
              options={options}
              onChange={patchOptions}
              overlays={overlays}
              onOverlays={patchOverlays}
              minScore={minScore}
              onMinScore={setMinScore}
            />
          </Panel>

          <Panel title="History" caption="Kept in this browser's IndexedDB.">
            <HistoryStrip
              runs={history}
              onRestore={restore}
              onClear={() => void clearHistory()}
              onExportAll={() => exportHistoryJson(history)}
            />
            <div className="settings">
              <Switch
                label="Store preview images"
                hint="thumbnails never leave this device"
                checked={storePreviews}
                onChange={setStorePreviews}
              />
            </div>
          </Panel>
        </aside>

        <main className="main">
          <SourcePicker
            tab={tab}
            activeSample={activeSample}
            onTab={setTab}
            onSample={pickSample}
            onFile={(file) => void acceptFile(file)}
            cameraStatus={cameraStatus}
            cameraError={cameraError}
            facing={facing}
            mirrored={mirror}
            onMirror={setMirror}
            onStartCamera={startCamera}
            onStopCamera={stopCamera}
            onSwitchCamera={switchFacing}
            live={live}
            onLive={setLive}
            cadence={cadence}
            onCadence={setCadence}
            canRun={canRun}
            busy={running}
            onRun={() => void runOnce()}
          />

          <CameraStage
            mode={mode}
            imageUrl={image?.url ?? null}
            imageName={image?.name ?? null}
            aspect={aspect}
            mirrored={mirror}
            busy={running}
            live={live}
            result={result}
            overlays={overlays}
            minScore={minScore}
            activeObj={activeObj}
            activeText={hoverText}
            videoRef={videoRef}
            imgRef={imgRef}
            onMediaMeta={(width, height) => {
              if (width > 1 && height > 1) setAspect(width / height);
            }}
            onHoverObj={setHoverObj}
            onPickObj={(index) => setPinnedObj((current) => (current === index ? -1 : index))}
            onDropFile={(file) => void acceptFile(file)}
            onRequestFile={() => fileRef.current?.click()}
            onStartCamera={startCamera}
            cameraError={cameraError}
          />

          <StatusBar
            phase={engine.phase}
            message={engine.message}
            progress={engine.progress}
            running={running}
            meta={meta}
            objects={result?.objects?.length ?? 0}
            texts={result?.text?.length ?? 0}
          />

          <ResultsPanel
            result={result}
            meta={meta}
            options={options}
            minScore={minScore}
            activeObj={activeObj}
            activeText={hoverText}
            onHoverObj={setHoverObj}
            onPickObj={(index) => setPinnedObj((current) => (current === index ? -1 : index))}
            onHoverText={setHoverText}
            onExport={(kind) => void exportAs(kind)}
            busy={running}
            error={runError}
          />

          <footer className="footnote">
            <p>
              51.3M parameters, 21.6 MB at 2 bits, running in WebAssembly in a worker. Predictions come from a
              quantised model: scores are approximate, OCR covers Latin script only, and masks are coarse.
            </p>
            <p>
              Samples: {SAMPLES.map((sample) => sample.label).join(" · ")}. Weights: Apache-2.0, Cactus
              Compute.
            </p>
          </footer>
        </main>
      </div>

      {docsMounted ? (
        <Suspense
          fallback={
            <main className="doc-view">
              <p className="muted">Loading the PDF reader…</p>
            </main>
          }
        >
          <DocumentLab visible={view === "documents"} />
        </Suspense>
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void acceptFile(file);
          event.target.value = "";
        }}
      />
    </div>
  );
}
