import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildLayout, hasHeaderText, tableHeader, tableRows, type DocCell, type DocTable } from "../lib/docLayout";
import { exportDocJson, exportDocMarkdown, exportTableCsv, type DocPageExport } from "../lib/docExport";
import { describeError } from "../lib/format";
import { openPdf, type PdfDoc, type PdfPage } from "../lib/pdf";

const RENDER_SCALE = 2;

async function describePage(doc: PdfDoc, number: number) {
  const next = await doc.page(number);
  return { width: next.width, height: next.height, layout: buildLayout(next.runs, next.width) };
}

export default function DocumentLab({ visible }: { visible: boolean }) {
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [fileName, setFileName] = useState("");
  const [pageNo, setPageNo] = useState(1);
  const [page, setPage] = useState<PdfPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hot, setHot] = useState<DocCell | null>(null);
  const [showLines, setShowLines] = useState(false);
  const [exporting, setExporting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (doc) void doc.destroy();
    };
  }, [doc]);

  const load = useCallback(async (file: File) => {
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
      setError("That file is not a PDF. This lab reads the text layer inside PDFs; images need OCR, which is not part of this build.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await openPdf(file);
      setFileName(file.name);
      setDoc(next);
      setPageNo(1);
    } catch (cause) {
      setDoc(null);
      setPage(null);
      setError(describeError(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    setBusy(true);
    setHot(null);
    (async () => {
      try {
        const next = await doc.page(pageNo);
        if (cancelled) return;
        setPage(next);
        const canvas = canvasRef.current;
        if (canvas) await doc.render(pageNo, canvas, RENDER_SCALE);
      } catch (cause) {
        if (!cancelled) setError(describeError(cause));
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, pageNo]);

  const layout = useMemo(() => (page ? buildLayout(page.runs, page.width) : null), [page]);

  // JSON and Markdown describe the whole document, so every page is parsed on
  // export rather than silently exporting whichever page happens to be open.
  const runExport = useCallback(
    async (kind: "json" | "md") => {
      if (!doc || !page || !layout) return;
      setExporting(true);
      setError(null);
      try {
        const pages: DocPageExport[] = [];
        for (let number = 1; number <= doc.pageCount; number += 1) {
          const current =
            number === pageNo ? { width: page.width, height: page.height, layout } : await describePage(doc, number);
          pages.push({ page: number, ...current });
        }
        if (kind === "json") exportDocJson({ fileName, pages });
        else exportDocMarkdown({ fileName, pages });
      } catch (cause) {
        setError(describeError(cause));
      } finally {
        setExporting(false);
      }
    },
    [doc, fileName, layout, page, pageNo],
  );

  const tableCells: DocCell[] = (layout?.tables.flatMap((table) => table.rows.flat()) ?? []).filter(
    (cell): cell is DocCell => cell !== null,
  );

  return (
    <main className={visible ? "doc-view" : "doc-view is-hidden"}>
      <section className="doc-toolbar">
        <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()}>
          Choose a PDF
        </button>
        <span className="muted doc-file">
          {fileName || "Text is read from the PDF's own text layer — nothing leaves this machine."}
        </span>

        {doc ? (
          <>
            <nav className="doc-pager" aria-label="Pages">
              <button
                type="button"
                className="btn"
                disabled={pageNo <= 1 || busy}
                onClick={() => setPageNo((current) => Math.max(1, current - 1))}
              >
                ‹
              </button>
              <span>
                Page {pageNo} / {doc.pageCount}
              </span>
              <button
                type="button"
                className="btn"
                disabled={pageNo >= doc.pageCount || busy}
                onClick={() => setPageNo((current) => Math.min(doc.pageCount, current + 1))}
              >
                ›
              </button>
            </nav>
            <div className="doc-actions">
              <button
                type="button"
                className="btn"
                disabled={!layout || exporting}
                title={`Every page of this ${doc.pageCount}-page document`}
                onClick={() => void runExport("json")}
              >
                {exporting ? "Exporting…" : "Export JSON"}
              </button>
              <button
                type="button"
                className="btn"
                disabled={!layout || exporting}
                title={`Every page of this ${doc.pageCount}-page document`}
                onClick={() => void runExport("md")}
              >
                {exporting ? "Exporting…" : "Export Markdown"}
              </button>
            </div>
          </>
        ) : null}
      </section>

      {error ? <p className="error-text doc-error">{error}</p> : null}

      {!doc ? (
        <section className="doc-intro">
          <h2>Read a PDF as data, not as a screenshot</h2>
          <p>
            The text layer inside the PDF already carries every character and its position, so this mode copies the real
            text instead of guessing at pixels. Numbers stay exactly as printed.
          </p>
          <ul>
            <li>Rows are rebuilt by grouping text on shared baselines; wrapped lines are folded back into their cell.</li>
            <li>Tables are laid out against the header row&apos;s columns, so cell counts and alignment survive.</li>
            <li>Labels such as <em>Balance Due: $0.00</em> are lifted into a key/value list, and amounts keep their type.</li>
          </ul>
          <p className="doc-limit">
            Limit: a scanned PDF has no text layer, and this build does not run OCR. Pages without text are reported as
            empty rather than filled with plausible-looking guesses.
          </p>
        </section>
      ) : (
        <div className="doc-grid">
          <div className="doc-stage">
            <div className="doc-page">
              <canvas ref={canvasRef} className="doc-canvas" />
              {page ? (
                <svg className="doc-overlay" viewBox={`0 0 ${page.width} ${page.height}`} preserveAspectRatio="none" aria-hidden="true">
                  {tableCells.map((cell, index) => (
                    <rect
                      key={`${cell.x0}-${cell.y0}-${index}`}
                      x={cell.x0}
                      y={cell.y0}
                      width={Math.max(1, cell.x1 - cell.x0)}
                      height={Math.max(1, cell.y1 - cell.y0)}
                      className={hot === cell ? "doc-box is-hot" : "doc-box"}
                    />
                  ))}
                </svg>
              ) : null}
              {busy ? <div className="doc-busy">Reading…</div> : null}
            </div>
            {page ? (
              <p className="doc-meta">
                Page {page.pageNumber} · {Math.round(page.width)} × {Math.round(page.height)} pt · {page.runs.length} text runs ·{" "}
                {layout?.tables.length ?? 0} table{(layout?.tables.length ?? 0) === 1 ? "" : "s"}
              </p>
            ) : null}
          </div>

          <aside className="doc-side">
            {page && page.runs.length === 0 ? (
              <div className="doc-card doc-warn">
                <h3>No text on this page</h3>
                <p>
                  This page is a picture of text, so there is nothing to read without OCR. Rendered or scanned pages need
                  an OCR engine — this build deliberately does not invent values.
                </p>
              </div>
            ) : null}

            {layout && layout.fields.length ? (
              <div className="doc-card">
                <h3>Key values</h3>
                <dl className="doc-fields">
                  {layout.fields.map((field, index) => (
                    <div key={`${field.label}-${index}`} className={field.total ? "doc-field is-total" : "doc-field"}>
                      <dt>{field.label}</dt>
                      <dd className={`kind-${field.kind}`}>{field.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}

            {layout?.tables.map((table, index) => (
              <TableCard
                key={index}
                index={index}
                table={table}
                hot={hot}
                onHot={setHot}
                onExport={() => exportTableCsv(fileName, page?.pageNumber ?? 1, index, table)}
              />
            ))}

            {layout && !layout.tables.length && layout.lines.length ? (
              <div className="doc-card">
                <h3>Text</h3>
                <p className="muted">No table grid found on this page — the lines are listed below as printed.</p>
              </div>
            ) : null}

            {layout?.lines.length ? (
              <div className="doc-card">
                <button type="button" className="doc-disclosure" onClick={() => setShowLines((current) => !current)}>
                  {showLines ? "Hide" : "Show"} all {layout.lines.length} text lines
                </button>
                {showLines ? (
                  <pre className="doc-lines">{layout.lines.join("\n")}</pre>
                ) : null}
              </div>
            ) : null}
          </aside>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void load(file);
          event.target.value = "";
        }}
      />
    </main>
  );
}

function TableCard({
  table,
  index,
  hot,
  onHot,
  onExport,
}: {
  table: DocTable;
  index: number;
  hot: DocCell | null;
  onHot: (cell: DocCell | null) => void;
  onExport: () => void;
}) {
  const header = hasHeaderText(table) ? tableHeader(table) : [];
  const rows = tableRows(table);
  const width = Math.max(header.length, ...rows.map((row) => row.length), 1);

  return (
    <div className="doc-card doc-table-card">
      <header className="doc-card-head">
        <h3>
          Table {index + 1}
          <small>
            {rows.length} row{rows.length === 1 ? "" : "s"} · {width} column{width === 1 ? "" : "s"}
          </small>
        </h3>
        <button type="button" className="btn btn-ghost" onClick={onExport}>
          CSV
        </button>
      </header>
      <div className="doc-table-wrap">
        <table className="doc-table">
          {header.length ? (
            <thead>
              <tr>
                {Array.from({ length: width }, (_, column) => (
                  <th key={column}>{header[column] ?? ""}</th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {table.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {Array.from({ length: width }, (_, column) => {
                  const cell = row[column] ?? null;
                  return (
                    <td
                      key={column}
                      className={cell && hot === cell ? "is-hot" : undefined}
                      onMouseEnter={() => onHot(cell)}
                      onMouseLeave={() => onHot(null)}
                    >
                      {cell ? cell.text : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
