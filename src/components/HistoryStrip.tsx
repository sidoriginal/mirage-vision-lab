import { useEffect, useState } from "react";
import { timeAgo } from "../lib/format";
import type { HistoryRecord } from "../lib/types";

function Thumb({ run }: { run: HistoryRecord }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!run.thumb) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(run.thumb);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [run.thumb]);

  if (!url) return <span className="thumb-fallback" aria-hidden="true" />;
  return <img className="thumb-img" src={url} alt="" />;
}

interface Props {
  runs: HistoryRecord[];
  onRestore: (run: HistoryRecord) => void;
  onClear: () => void;
  onExportAll: () => void;
}

export function HistoryStrip({ runs, onRestore, onClear, onExportAll }: Props) {
  if (!runs.length) {
    return <p className="muted empty-note">Runs you make are kept here, in this browser only.</p>;
  }

  return (
    <div className="history">
      <ul className="history-list">
        {runs.map((run) => (
          <li key={run.id ?? run.at}>
            <button type="button" className="history-item" onClick={() => onRestore(run)}>
              <Thumb run={run} />
              <span className="history-text">
                <span className="history-time">{timeAgo(run.at)}</span>
                <span className="history-meta">
                  {run.source} · {run.result.objects?.length ?? 0} obj · {run.result.text?.length ?? 0} txt
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="history-actions">
        <button type="button" className="btn btn-ghost" onClick={onExportAll}>
          Export all
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClear}>
          Clear
        </button>
      </div>
    </div>
  );
}
