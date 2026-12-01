import type { CameraStatus, Facing } from "../lib/camera";
import { Segment } from "./ui/controls";

export type SourceTab = "sample" | "upload" | "camera";

export interface Sample {
  id: string;
  file: string;
  label: string;
  hint: string;
}

export const SAMPLES: Sample[] = [
  { id: "stop-sign", file: "samples/stop-sign.jpg", label: "Stop sign", hint: "OCR · ARRÊT" },
  { id: "desk", file: "samples/desk.jpg", label: "Desk", hint: "objects" },
  { id: "kitchen", file: "samples/kitchen.jpg", label: "Kitchen", hint: "objects" },
];

interface Props {
  tab: SourceTab;
  activeSample: string | null;
  onTab: (tab: SourceTab) => void;
  onSample: (sample: Sample) => void;
  onFile: (file: File) => void;
  cameraStatus: CameraStatus;
  cameraError: string | null;
  facing: Facing;
  mirrored: boolean;
  onMirror: (mirrored: boolean) => void;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onSwitchCamera: () => void;
  live: boolean;
  onLive: (live: boolean) => void;
  cadence: number;
  onCadence: (seconds: number) => void;
  canRun: boolean;
  busy: boolean;
  onRun: () => void;
}

export function SourcePicker({
  tab,
  activeSample,
  onTab,
  onSample,
  onFile,
  cameraStatus,
  cameraError,
  facing,
  mirrored,
  onMirror,
  onStartCamera,
  onStopCamera,
  onSwitchCamera,
  live,
  onLive,
  cadence,
  onCadence,
  canRun,
  busy,
  onRun,
}: Props) {
  return (
    <section className="source">
      <div className="source-top">
        <Segment
          label="Frame source"
          value={tab}
          onChange={onTab}
          options={[
            { value: "sample", label: "Samples" },
            { value: "upload", label: "Upload" },
            { value: "camera", label: "Camera" },
          ]}
        />
        <div className="source-run">
          <button type="button" className="btn btn-primary" disabled={!canRun || busy} onClick={onRun}>
            {busy ? "Working…" : "Describe frame"}
          </button>
        </div>
      </div>

      {tab === "sample" ? (
        <div className="sample-row">
          {SAMPLES.map((sample) => {
            const url = `${import.meta.env.BASE_URL}${sample.file}`;
            return (
              <button
                key={sample.id}
                type="button"
                className={`sample${activeSample === sample.id ? " is-on" : ""}`}
                onClick={() => onSample(sample)}
              >
                <img src={url} alt="" loading="lazy" />
                <span>{sample.label}</span>
                <small>{sample.hint}</small>
              </button>
            );
          })}
        </div>
      ) : null}

      {tab === "upload" ? (
        <div className="upload-row">
          <label className="file-btn">
            <input
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onFile(file);
                event.target.value = "";
              }}
            />
            Choose an image
          </label>
          <p className="muted">…or drop one on the frame, or paste from the clipboard.</p>
        </div>
      ) : null}

      {tab === "camera" ? (
        <div className="camera-row">
          {cameraStatus === "live" ? (
            <>
              <button type="button" className="btn" onClick={onSwitchCamera}>
                Switch to {facing === "user" ? "rear" : "front"}
              </button>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={mirrored}
                  onChange={(event) => onMirror(event.target.checked)}
                />
                Mirror preview
              </label>
              <button
                type="button"
                className={`btn${live ? " btn-live" : ""}`}
                onClick={() => onLive(!live)}
                disabled={busy || cameraStatus !== "live"}
              >
                {live ? "Stop live" : "Start live"}
              </button>
              <label className="inline-range">
                every
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={cadence}
                  onChange={(event) => onCadence(Number(event.target.value))}
                />
                <span>{cadence}s</span>
              </label>
              <button type="button" className="btn btn-ghost" onClick={onStopCamera}>
                Stop camera
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onStartCamera}
                disabled={cameraStatus === "starting"}
              >
                {cameraStatus === "starting" ? "Starting…" : "Start camera"}
              </button>
              <p className="muted">
                Live mode re-reads the frame on a timer; a pass takes seconds, so the interval is a
                floor, not a frame rate.
              </p>
            </>
          )}
          {cameraError ? <p className="error-text">{cameraError}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
