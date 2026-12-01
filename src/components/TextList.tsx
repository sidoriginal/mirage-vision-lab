import { useState } from "react";
import type { MirageText } from "../lib/types";

interface Props {
  texts: MirageText[];
  minScore: number;
  active: number;
  onHover: (index: number) => void;
}

export function TextList({ texts, minScore, active, onHover }: Props) {
  const [copied, setCopied] = useState<number | null>(null);

  const shown = texts
    .map((text, index) => ({ text, index }))
    .filter(({ text }) => typeof text.score !== "number" || text.score >= minScore);

  if (!texts.length) {
    return (
      <p className="muted empty-note">
        No text was read in this frame. OCR covers Latin script only, so raise the resolution or the number of
        text lines if a label is being missed.
      </p>
    );
  }

  async function copy(value: string, index: number) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(index);
      window.setTimeout(() => setCopied((current) => (current === index ? null : current)), 1400);
    } catch {
      setCopied(null);
    }
  }

  return (
    <ul className="obj-list" onPointerLeave={() => onHover(-1)}>
      {shown.map(({ text, index }) => (
        <li key={index}>
          <button
            type="button"
            className={`obj-item text-item${index === active ? " is-active" : ""}`}
            onPointerEnter={() => onHover(index)}
            onFocus={() => onHover(index)}
            onClick={() => copy(text.string ?? "", index)}
            title={text.string ? "Click to copy" : "No string"}
          >
            <span className="obj-name">“{text.string ?? "—"}”</span>
            {typeof text.score === "number" ? (
              <span className="obj-score">{text.score.toFixed(2)}</span>
            ) : null}
            <span className="obj-bits">{copied === index ? "copied" : "click to copy"}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
