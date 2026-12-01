import { useRef } from "react";

export type ExportKind = "json" | "md" | "csv" | "txt" | "png";

const ITEMS: { kind: ExportKind; label: string; hint: string }[] = [
  { kind: "json", label: "JSON", hint: "full record + options" },
  { kind: "md", label: "Markdown", hint: "readable report" },
  { kind: "csv", label: "Objects CSV", hint: "names, scores, boxes" },
  { kind: "txt", label: "OCR text", hint: "strings only" },
  { kind: "png", label: "Annotated PNG", hint: "frame + overlays" },
];

export function ExportMenu({
  disabled,
  onExport,
}: {
  disabled: boolean;
  onExport: (kind: ExportKind) => void;
}) {
  const ref = useRef<HTMLDetailsElement | null>(null);

  return (
    <details className="export" ref={ref}>
      <summary
        className={`btn btn-ghost${disabled ? " is-disabled" : ""}`}
        aria-disabled={disabled}
        onClick={(event) => {
          if (disabled) event.preventDefault();
        }}
      >
        Export ▾
      </summary>
      <div className="export-menu">
        {ITEMS.map((item) => (
          <button
            key={item.kind}
            type="button"
            disabled={disabled}
            onClick={() => {
              onExport(item.kind);
              if (ref.current) ref.current.open = false;
            }}
          >
            <span>{item.label}</span>
            <small>{item.hint}</small>
          </button>
        ))}
      </div>
    </details>
  );
}
