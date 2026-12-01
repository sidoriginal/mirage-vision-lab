import type { TextRun } from "./pdf";

export interface DocCell {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface DocRow {
  y0: number;
  y1: number;
  cells: DocCell[];
}

export interface DocColumn {
  /** horizontal extent of the column, used for the hover overlay */
  x0: number;
  x1: number;
  center: number;
}

export interface DocTable {
  /** null when the block had no plausible header row */
  header: (DocCell | null)[];
  columns: DocColumn[];
  rows: (DocCell | null)[][];
}

export type FieldKind = "money" | "date" | "id" | "text";

export interface DocField {
  label: string;
  value: string;
  kind: FieldKind;
  /** true when the value looked like a total/due/balance line */
  total: boolean;
}

export interface DocLayout {
  /** every extracted line, in reading order — the honest fallback view */
  lines: string[];
  rows: DocRow[];
  tables: DocTable[];
  fields: DocField[];
}

const MONEY = /^\(?-?\$?\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?\)?$/;
const DATE = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/;
const ID = /^[A-Z]{1,5}[- ]?\d{3,}$/;
const TOTAL_LABEL = /\b(total|totals|amount|balance|due|subtotal|payment)\b/i;

function classify(value: string): FieldKind | null {
  const v = value.trim();
  if (!v) return null;
  if (MONEY.test(v) && /\d/.test(v)) return "money";
  if (DATE.test(v)) return "date";
  if (ID.test(v)) return "id";
  return null;
}

/** Groups runs into visual lines, tolerant of small baseline jitter. */
function groupLines(runs: TextRun[]): TextRun[][] {
  const sorted = [...runs].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: { bottom: number; runs: TextRun[] }[] = [];
  for (const run of sorted) {
    const bottom = run.y + run.height;
    const line = lines[lines.length - 1];
    if (line && Math.abs(line.bottom - bottom) <= Math.max(1.5, run.height * 0.45)) {
      line.runs.push(run);
      line.bottom = Math.max(line.bottom, bottom);
    } else {
      lines.push({ bottom, runs: [run] });
    }
  }
  return lines.map((line) => line.runs);
}

function joinText(left: string, right: string, gap: number, height: number): string {
  if (!left) return right;
  if (gap > height * 0.18 && !/[-/]$/.test(left) && !/^[,.;:)]/.test(right)) return `${left} ${right}`;
  return left + right;
}

/**
 * Splits a line into cells. pdf.js emits table cells as separate runs, so a
 * run boundary wider than roughly half an em is treated as a column gutter.
 */
function toCells(runs: TextRun[]): DocCell[] {
  const ordered = [...runs].sort((a, b) => a.x - b.x);
  const cells: DocCell[] = [];
  for (const run of ordered) {
    const cell = cells[cells.length - 1];
    const gap = cell ? run.x - cell.x1 : Number.POSITIVE_INFINITY;
    // Runs that merely touch or slightly overlap the previous one are separate
    // cells — table columns are routinely packed tighter than a space.
    const gutter = Math.max(1.8, run.height * 0.3);
    const overlap = -Math.max(2, run.height * 0.4);
    // A cell holding nothing but an amount or a date cannot continue into the
    // next one, so even a hairline gap means a new cell.
    const valueLeft = cell ? MONEY.test(cell.text.trim()) || DATE.test(cell.text.trim()) : false;
    if (!cell || gap > gutter || gap < overlap || (valueLeft && gap > 0.4)) {
      cells.push({
        text: run.text.trim(),
        x0: run.x,
        y0: run.y,
        x1: run.x + run.width,
        y1: run.y + run.height,
      });
      continue;
    }
    cell.text = joinText(cell.text, run.text.trim(), gap, run.height);
    cell.x1 = Math.max(cell.x1, run.x + run.width);
    cell.y0 = Math.min(cell.y0, run.y);
    cell.y1 = Math.max(cell.y1, run.y + run.height);
  }
  return cells.filter((cell) => cell.text.length > 0).flatMap(splitMergedValues);
}

const VALUE_TOKEN = /^(?:\(?-?\$?\d[\d,]*\.\d{2}\)?|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{1,3}(?:,\d{3})+|\d+)$/;

/**
 * pdf.js concatenates text runs separated by less than a space, so two tight
 * numeric columns can arrive as one item ("$200.00 $0.00"). When every part is
 * a complete value, split them back apart and share the width by character
 * count — an approximation, but never a silent fusion of two amounts.
 */
function splitMergedValues(cell: DocCell): DocCell[] {
  const parts = cell.text.trim().split(/\s+/);
  if (parts.length < 2 || !parts.every((part) => VALUE_TOKEN.test(part))) return [cell];
  const characters = parts.reduce((sum, part) => sum + part.length, 0);
  const width = cell.x1 - cell.x0;
  let cursor = cell.x0;
  return parts.map((part) => {
    const partWidth = characters > 0 ? (part.length / characters) * width : 0;
    const piece: DocCell = {
      text: part,
      x0: cursor,
      x1: cursor + partWidth,
      y0: cell.y0,
      y1: cell.y1,
    };
    cursor += partWidth;
    return piece;
  });
}

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/**
 * A one-cell row that sits directly under a wide row is wrapped text belonging
 * to the cell above it ("…1-2 Region" / "adjustment"). Anything else stands on
 * its own, so headings are never absorbed into a table.
 */
function mergeContinuations(rows: DocRow[]): DocRow[] {
  const out: DocRow[] = [];
  for (const row of rows) {
    const prev = out[out.length - 1];
    const cell = row.cells[0];
    if (row.cells.length === 1 && prev && prev.cells.length >= 3 && cell) {
      const height = Math.max(2, cell.y1 - cell.y0);
      const gap = cell.y0 - prev.y1;
      if (gap <= height * 0.9 && gap >= -height * 0.4) {
        let best: DocCell | null = null;
        let bestOverlap = 0;
        for (const candidate of prev.cells) {
          const shared = overlap(candidate.x0, candidate.x1, cell.x0, cell.x1);
          if (shared > bestOverlap) {
            bestOverlap = shared;
            best = candidate;
          }
        }
        const narrow = Math.min(cell.x1 - cell.x0, best ? best.x1 - best.x0 : 0);
        if (best && narrow > 0 && bestOverlap / narrow > 0.6) {
          best.text = `${best.text} ${cell.text}`.replace(/\s+/g, " ").trim();
          best.x1 = Math.max(best.x1, cell.x1);
          best.y1 = Math.max(best.y1, cell.y1);
          continue;
        }
      }
    }
    out.push(row);
  }
  return out;
}

function alignedX(a: DocCell, b: DocCell): boolean {
  const shared = overlap(a.x0, a.x1, b.x0, b.x1);
  const narrow = Math.max(1, Math.min(a.x1 - a.x0, b.x1 - b.x0));
  return shared / narrow > 0.55;
}

function cellCenter(cell: DocCell): number {
  return (cell.x0 + cell.x1) / 2;
}

/**
 * Builds the column ranges from the header cells, widening each one to the
 * midpoint of its neighbour so the whole table width is covered. Header labels
 * are often centred over their data, so ranges beat centre matching.
 */
function columnsFromHeader(cells: DocCell[], pageWidth: number): DocColumn[] {
  const ordered = [...cells].sort((a, b) => a.x0 - b.x0);
  return ordered.map((cell, index) => {
    const prev = ordered[index - 1];
    const next = ordered[index + 1];
    const left = prev ? (prev.x1 + cell.x0) / 2 : Math.min(0, cell.x0 - 8);
    const right = next ? (cell.x1 + next.x0) / 2 : Math.max(pageWidth, cell.x1 + 8);
    return {
      x0: left,
      x1: right,
      center: (Math.max(left, cell.x0) + Math.min(right, cell.x1)) / 2,
    };
  });
}

/** Column detection for blocks with no header: cluster left edges. */
function columnsFromCells(rows: DocRow[]): DocColumn[] {
  const cells = rows.flatMap((row) => row.cells);
  const edges = cells.map((cell) => cell.x0).sort((a, b) => a - b);
  if (!edges.length) return [];
  const clusters: { left: number; right: number; count: number }[] = [];
  for (const edge of edges) {
    const last = clusters[clusters.length - 1];
    if (last && Math.abs(edge - last.right) <= 6) {
      last.right = (last.right * last.count + edge) / (last.count + 1);
      last.count += 1;
    } else {
      clusters.push({ left: edge, right: edge, count: 1 });
    }
  }
  const anchors = clusters.map((cluster) => cluster.right);
  return anchors.map((anchor, index) => {
    const next = anchors[index + 1] ?? anchor + 120;
    return { x0: anchor - 6, x1: next - 6, center: (anchor + next) / 2 - 6 };
  });
}

/** Widest overlap wins; a cell outside every column falls back to the nearest centre. */
function assign(cell: DocCell, columns: DocColumn[]): number {
  let best = 0;
  let widest = 0;
  for (let index = 0; index < columns.length; index += 1) {
    const shared = overlap(columns[index].x0, columns[index].x1, cell.x0, cell.x1);
    if (shared > widest) {
      widest = shared;
      best = index;
    }
  }
  if (widest > 0) return best;

  const center = cellCenter(cell);
  let nearest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < columns.length; index += 1) {
    const distance = Math.abs(center - columns[index].center);
    if (distance < nearest) {
      nearest = distance;
      best = index;
    }
  }
  return best;
}

function toTable(rows: DocRow[], pageWidth: number): DocTable {
  const widest = rows.reduce((best, row) => (row.cells.length > best.cells.length ? row : best), rows[0]);
  const useHeader = widest.cells.length >= 2 && rows[0] === widest;
  const header = useHeader ? [...widest.cells].sort((a, b) => a.x0 - b.x0) : [];
  const columns = useHeader ? columnsFromHeader(header, pageWidth) : columnsFromCells(rows);
  const body = useHeader ? rows.slice(1) : rows;

  const grid = body.map((row) => {
    const slots: (DocCell | null)[] = columns.map(() => null);
    for (const cell of row.cells) {
      const index = assign(cell, columns);
      const existing = slots[index];
      slots[index] = existing
        ? { ...existing, text: `${existing.text} ${cell.text}`.trim(), x0: Math.min(existing.x0, cell.x0), x1: Math.max(existing.x1, cell.x1) }
        : cell;
    }
    return slots;
  });

  return { header: useHeader ? header : columns.map(() => null), columns, rows: grid };
}

function detectFields(rows: DocRow[], skip: Set<DocCell>): DocField[] {
  const fields: DocField[] = [];
  const push = (label: string, value: string, kind: FieldKind) => {
    const cleanLabel = label.replace(/[:\s]+$/, "").trim();
    if (!cleanLabel || cleanLabel.length > 48) return;
    if (fields.some((field) => field.label === cleanLabel && field.value === value)) return;
    fields.push({ label: cleanLabel, value: value.trim(), kind, total: TOTAL_LABEL.test(cleanLabel) });
  };

  for (const row of rows) {
    const cells = row.cells.filter((cell) => !skip.has(cell));
    if (!cells.length) continue;
    if (cells.length === 1) {
      const match = /^(.{2,48}?):\s*(.+)$/.exec(cells[0].text.trim());
      if (match) {
        const kind = classify(match[2]) ?? "text";
        push(match[1], match[2], kind);
      }
      continue;
    }
    // A label cell followed by a value cell, e.g. "Balance Due | $0.00".
    for (let index = 0; index < cells.length - 1; index += 1) {
      const label = cells[index].text.trim();
      const next = cells[index + 1].text.trim();
      if (!/[:]$/.test(label)) continue;
      push(label, next, classify(next) ?? "text");
    }
    const first = cells[0].text.trim();
    const second = cells[1].text.trim();
    const kind = classify(second);
    if (kind && /^[A-Z][^$]{1,40}$/.test(first) && !classify(first)) push(first, second, kind);
  }

  // Label row above a value row, as in the header box of a statement.
  for (let index = 1; index < rows.length; index += 1) {
    const labels = rows[index - 1].cells;
    const values = rows[index].cells;
    if (labels.length < 2 || labels.length !== values.length) continue;
    const stacked = values[0].y0 - labels[0].y1;
    if (stacked < -1 || stacked > Math.max(6, (labels[0].y1 - labels[0].y0) * 1.4)) continue;
    const labelled = labels.every((cell) => !classify(cell.text) && cell.text.trim().length > 0 && cell.text.length < 40);
    const valued = values.every((cell) => classify(cell.text));
    if (!labelled || !valued) continue;
    labels.forEach((label, column) => {
      const value = values[column].text.trim();
      push(label.text, value, classify(value) ?? "text");
    });
  }

  // A label with its value directly underneath but in its own column band —
  // the usual shape of a header box that sits beside a left-hand address.
  const all = rows.flatMap((row) => row.cells).filter((cell) => !skip.has(cell));
  for (const label of all) {
    const text = label.text.trim();
    if (classify(text) || text.length < 3 || text.length > 42) continue;
    const below = all
      .filter((cell) => cell !== label)
      .map((cell) => ({ cell, drop: cell.y0 - label.y1 }))
      .filter(({ cell, drop }) => drop > -1 && drop < 34 && alignedX(cell, label) && classify(cell.text))
      .sort((a, b) => a.drop - b.drop)[0];
    if (below) push(text, below.cell.text, classify(below.cell.text) ?? "text");
  }
  return fields;
}

export function buildLayout(runs: TextRun[], pageWidth: number): DocLayout {
  const lines = groupLines(runs);
  const rows: DocRow[] = [];
  for (const line of lines) {
    const cells = toCells(line);
    if (!cells.length) continue;
    rows.push({
      y0: Math.min(...cells.map((cell) => cell.y0)),
      y1: Math.max(...cells.map((cell) => cell.y1)),
      cells,
    });
  }

  const merged = mergeContinuations(rows);

  const blocks: DocRow[][] = [];
  let current: DocRow[] = [];
  for (const row of merged) {
    if (row.cells.length >= 2) {
      current.push(row);
    } else if (current.length) {
      blocks.push(current);
      current = [];
    }
  }
  if (current.length) blocks.push(current);

  const tables = blocks.filter((block) => block.length >= 2).map((block) => toTable(block, pageWidth));

  const inTable = new Set<DocCell>();
  for (const table of tables) {
    for (const cell of table.header) if (cell) inTable.add(cell);
    for (const row of table.rows) for (const cell of row) if (cell) inTable.add(cell);
  }

  return {
    lines: lines.map((line) => [...line].sort((a, b) => a.x - b.x).map((run) => run.text).join(" ").replace(/\s+/g, " ").trim()),
    rows: merged,
    tables,
    fields: detectFields(merged, inTable),
  };
}

export function tableRows(table: DocTable): string[][] {
  return table.rows.map((row) => row.map((cell) => (cell ? cell.text : "")));
}

export function tableHeader(table: DocTable): string[] {
  return table.header.map((cell) => (cell ? cell.text : ""));
}

export function hasHeaderText(table: DocTable): boolean {
  return table.header.some((cell) => Boolean(cell && cell.text.trim()));
}
