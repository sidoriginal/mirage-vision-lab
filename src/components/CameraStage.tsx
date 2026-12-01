import type { CSSProperties, RefObject } from "react";
import type { MirageResult, OverlayState } from "../lib/types";
import { OverlayCanvas } from "./OverlayCanvas";

interface Props {
  mode: "image" | "camera" | "empty";
  imageUrl: string | null;
  imageName: string | null;
  aspect: number | null;
  mirrored: boolean;
  busy: boolean;
  live: boolean;
  result: MirageResult | null;
  overlays: OverlayState;
  minScore: number;
  activeObj: number;
  activeText: number;
  videoRef: RefObject<HTMLVideoElement | null>;
  imgRef: RefObject<HTMLImageElement | null>;
  onMediaMeta: (width: number, height: number) => void;
  onHoverObj: (index: number) => void;
  onPickObj: (index: number) => void;
  onDropFile: (file: File) => void;
  onRequestFile: () => void;
  onStartCamera: () => void;
  cameraError: string | null;
}

export function CameraStage({
  mode,
  imageUrl,
  imageName,
  aspect,
  mirrored,
  busy,
  live,
  result,
  overlays,
  minScore,
  activeObj,
  activeText,
  videoRef,
  imgRef,
  onMediaMeta,
  onHoverObj,
  onPickObj,
  onDropFile,
  onRequestFile,
  onStartCamera,
  cameraError,
}: Props) {
  if (mode === "empty") {
    return (
      <div
        className="stage stage-empty"
        onDragOver={(event) => {
          event.preventDefault();
        }}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files?.[0];
          if (file) onDropFile(file);
        }}
      >
        <div className="empty-card">
          <div className="empty-glyph" aria-hidden="true">
            ◍
          </div>
          <h2>Point Mirage at something</h2>
          <p>
            Drop a photo here, paste from the clipboard, pick a sample, or start the camera. Frames are
            described on this device — nothing is uploaded.
          </p>
          <div className="empty-actions">
            <button type="button" className="btn btn-primary" onClick={onRequestFile}>
              Choose a photo
            </button>
            <button type="button" className="btn" onClick={onStartCamera}>
              Use camera
            </button>
          </div>
          {cameraError ? <p className="error-text">{cameraError}</p> : null}
        </div>
      </div>
    );
  }

  return (
    <div
      className="stage"
      onDragOver={(event) => {
        event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files?.[0];
        if (file) onDropFile(file);
      }}
    >
      <div className="stage-frame">
        <div
          className="stage-inner"
          style={{ "--ar": String(aspect ?? 1.5) } as CSSProperties}
        >
        {mode === "camera" ? (
          <video
            ref={videoRef}
            className={`stage-media${mirrored ? " is-mirrored" : ""}`}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={(event) =>
              onMediaMeta(event.currentTarget.videoWidth, event.currentTarget.videoHeight)
            }
          />
        ) : (
          <img
            ref={imgRef}
            className="stage-media"
            src={imageUrl ?? ""}
            alt={imageName ? `Source frame: ${imageName}` : "Source frame"}
            onLoad={(event) =>
              onMediaMeta(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)
            }
          />
        )}

        <OverlayCanvas
          result={result}
          overlays={overlays}
          minScore={minScore}
          activeObj={activeObj}
          activeText={activeText}
          mirror={mode === "camera" && mirrored}
          onHover={onHoverObj}
          onPick={onPickObj}
        />

        {busy ? (
          <div className="stage-busy">
            <span className="spinner" aria-hidden="true" />
            <span>Reading the frame…</span>
          </div>
        ) : null}

        {live ? (
          <span className="live-badge">
            <span className="live-dot" aria-hidden="true" />
            live
          </span>
        ) : null}
        </div>
      </div>

      <div className="stage-foot">
        <span className="stage-name">{mode === "camera" ? "Camera" : imageName ?? "Frame"}</span>
        <span className="stage-hint">
          {result ? "Hover the frame to highlight, click to pin." : "Run Mirage to see boxes and masks."}
        </span>
      </div>
    </div>
  );
}
