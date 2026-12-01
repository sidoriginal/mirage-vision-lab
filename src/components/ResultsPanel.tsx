import { useState } from "react";
import { formatMs, countLabel } from "../lib/format";
import { matchingPreset, summarizeOptions } from "../lib/options";
import type { MirageResult, RunMeta, RunOptions } from "../lib/types";
import { ExportMenu, type ExportKind } from "./ExportMenu";

export type { ExportKind };
import { ObjectList } from "./ObjectList";
import { TextList } from "./TextList";

type Tab = "description" | "objects" | "text" | "json";

interface Props {
  result: MirageResult | null;
  meta: RunMeta | null;
  options: RunOptions;
  minScore: number;
  activeObj: number;
  activeText: number;
  onHoverObj: (index: number) => void;
  onPickObj: (index: number) => void;
  onHoverText: (index: number) => void;
  onExport: (kind: ExportKind) => void;
  busy: boolean;
  error: string | null;
}

function relationName(result: MirageResult, id: number | undefined): string {
  if (id === undefined) return "?";
  const match =
    result.objects?.find((object) => object.id === id) ??
    result.regions?.find((object) => object.id === id);
  return match?.name ?? `#${id}`;
}

function DescriptionView({ result }: { result: MirageResult }) {
  const reasoning = typeof result.reasoning === "string" ? result.reasoning : "";
  const rawParts = reasoning
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);
  const langTag = rawParts[0]?.match(/^lang:\s*(\w+)$/i);
  const prose = langTag ? rawParts.slice(1) : rawParts;

  const scene =
    result.scene && typeof result.scene === "object" ? Object.entries(result.scene) : [];
  const relations = result.relations ?? [];
  const events = Array.isArray(result.events) ? result.events : [];

  if (!prose.length && !scene.length && !relations.length && !events.length) {
    return (
      <p className="muted empty-note">
        This run did not ask for a description. Turn on “Scene” or “Reasoning” in the options.
      </p>
    );
  }

  return (
    <div className="desc">
      {langTag ? <span className="tag">lang {langTag[1]}</span> : null}

      {prose.length ? (
        <div className="prose">
          {prose.map((sentence, index) => (
            <p key={index} className={index === prose.length - 1 && /^(cannot|can't|unable)/i.test(sentence) ? "dim" : undefined}>
              {sentence}
            </p>
          ))}
        </div>
      ) : null}

      {scene.length ? (
        <div className="kv">
          {scene.map(([key, value]) => (
            <div key={key} className="kv-row">
              <span className="kv-key">{key.replace(/_/g, " ")}</span>
              <span className="kv-value">
                {typeof value === "object" ? JSON.stringify(value) : String(value)}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {relations.length ? (
        <div className="block">
          <h3 className="sub-head">Relations</h3>
          <ul className="rel-list">
            {relations.map((relation, index) => (
              <li key={index}>
                <span className="rel-node">{relationName(result, relation.subject)}</span>
                <span className="rel-pred">{relation.predicate ?? "related to"}</span>
                <span className="rel-node">{relationName(result, relation.object)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {events.length ? (
        <div className="block">
          <h3 className="sub-head">Events</h3>
          <ul className="rel-list">
            {events.map((event, index) => (
              <li key={index} className="rel-node">
                {typeof event === "string" ? event : JSON.stringify(event)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function ResultsPanel({
  result,
  meta,
  options,
  minScore,
  activeObj,
  activeText,
  onHoverObj,
  onPickObj,
  onHoverText,
  onExport,
  busy,
  error,
}: Props) {
  const [tab, setTab] = useState<Tab>("description");
  const [copied, setCopied] = useState(false);

  const objects = result?.objects ?? [];
  const regions = result?.regions ?? [];
  const texts = result?.text ?? [];

  async function copyJson() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="results">
      <header className="results-head">
        <div className="results-title">
          <h2>Result</h2>
          {meta ? (
            <p className="results-meta">
              {formatMs(meta.ms)} · {meta.width}×{meta.height} px · {meta.source} ·{" "}
              {countLabel(objects.length, "object")} · {countLabel(texts.length, "string")}
            </p>
          ) : (
            <p className="results-meta">Nothing read yet</p>
          )}
        </div>
        <div className="results-tools">
          <span className="options-summary">{summarizeOptions(options, matchingPreset(options))}</span>
          <ExportMenu disabled={!result} onExport={onExport} />
        </div>
      </header>

      <nav className="tabs" aria-label="Result views">
        {(
          [
            ["description", "Description"],
            ["objects", `Objects ${objects.length + regions.length || ""}`.trim()],
            ["text", `Text ${texts.length || ""}`.trim()],
            ["json", "JSON"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`tab${tab === id ? " is-on" : ""}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="results-body">
        {error ? <p className="error-text">{error}</p> : null}

        {busy && !result ? (
          <p className="muted">First pass compiles and runs the model — this takes a few seconds.</p>
        ) : null}

        {!result && !busy ? (
          <p className="muted empty-note">
            Pick a source and press <strong>Describe frame</strong>. The first run also loads the 21.6 MB model,
            once, and caches it.
          </p>
        ) : null}

        {result && tab === "description" ? <DescriptionView result={result} /> : null}

        {result && tab === "objects" ? (
          <ObjectList
            objects={objects}
            regions={regions}
            minScore={minScore}
            active={activeObj}
            onHover={onHoverObj}
            onPick={onPickObj}
          />
        ) : null}

        {result && tab === "text" ? (
          <TextList texts={texts} minScore={minScore} active={activeText} onHover={onHoverText} />
        ) : null}

        {result && tab === "json" ? (
          <div className="json-wrap">
            <button type="button" className="btn btn-ghost json-copy" onClick={copyJson}>
              {copied ? "Copied" : "Copy JSON"}
            </button>
            <pre className="json">{JSON.stringify(result, null, 2)}</pre>
          </div>
        ) : null}
      </div>
    </section>
  );
}
