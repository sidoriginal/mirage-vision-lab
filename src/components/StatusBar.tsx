import { countLabel, formatMs, pct } from "../lib/format";
import type { EnginePhase, EngineProgress } from "../lib/mirageClient";
import type { RunMeta } from "../lib/types";

interface Props {
  phase: EnginePhase;
  message: string | null;
  progress: EngineProgress | null;
  running: boolean;
  meta: RunMeta | null;
  objects: number;
  texts: number;
}

export function StatusBar({ phase, message, progress, running, meta, objects, texts }: Props) {
  const ratio = progress ? pct(progress.loaded, progress.total) : 0;

  return (
    <div className="statusbar">
      <div className="status-left">
        {phase === "ready" ? (
          <>
            <span className="dot is-ok" aria-hidden="true" />
            <span>Engine ready · 21.6 MB weights in memory</span>
          </>
        ) : null}

        {phase === "loading" ? (
          <>
            <span className="dot is-busy" aria-hidden="true" />
            <span>
              {progress
                ? `Loading ${progress.asset === "model" ? "weights" : "engine"} ${Math.round(ratio * 100)}%`
                : "Starting the engine…"}
            </span>
            <span className="mini-bar" aria-hidden="true">
              <i style={{ width: `${Math.max(4, ratio * 100)}%` }} />
            </span>
          </>
        ) : null}

        {phase === "error" ? (
          <>
            <span className="dot is-err" aria-hidden="true" />
            <span>{message ?? "The engine failed to start."}</span>
          </>
        ) : null}

        {phase === "idle" ? (
          <>
            <span className="dot" aria-hidden="true" />
            <span>Engine idle</span>
          </>
        ) : null}
      </div>

      <div className="status-right">
        {running
          ? "reading…"
          : meta
            ? `${formatMs(meta.ms)} · ${countLabel(objects, "object")} · ${countLabel(texts, "string")}`
            : "no result yet"}
      </div>
    </div>
  );
}
