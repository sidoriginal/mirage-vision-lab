import { hasHeaderText, tableHeader, tableRows, type DocLayout, type DocTable } from "./docLayout";
import { download } from "./export";
import { stamp } from "./format";

export interface DocPageExport {
  page: number;
  width: number;
  height: number;
  layout: DocLayout;
}

export interface DocExportInput {
  fileName: string;
  pages: DocPageExport[];
}

function matrix(table: DocTable): string[][] {
  const rows = tableRows(table);
  return hasHeaderText(table) ? [tableHeader(table), ...rows] : rows;
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function baseName(fileName: string): string {
  return (fileName || "document").replace(/\.pdf$/i, "").replace(/[^a-z0-9._-]+/gi, "-").slice(0, 48) || "document";
}

export function exportTableCsv(fileName: string, pageNo: number, index: number, table: DocTable): void {
  const rows = matrix(table).map((row) => row.map(csvCell).join(","));
  download(
    new Blob([`${rows.join("\r\n")}\r\n`], { type: "text/csv" }),
    `${baseName(fileName)}-p${pageNo}-table${index + 1}.csv`,
  );
}

export function exportDocJson(input: DocExportInput): void {
  const payload = {
    generator: "Mirage Vision Lab — documents",
    createdAt: new Date().toISOString(),
    file: input.fileName,
    note: "Text taken from the PDF text layer. No OCR was run, so nothing here is a guess.",
    pages: input.pages.map((page) => ({
      page: page.page,
      width: Math.round(page.width),
      height: Math.round(page.height),
      tables: page.layout.tables.map((table) => ({
        header: table.header.map((cell) => (cell ? cell.text : "")),
        rows: tableRows(table),
      })),
      fields: page.layout.fields.map((field) => ({
        label: field.label,
        value: field.value,
        kind: field.kind,
        total: field.total,
      })),
      lines: page.layout.lines,
    })),
  };
  download(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), `doc-${stamp(Date.now())}.json`);
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

export function exportDocMarkdown(input: DocExportInput): void {
  const out: string[] = [`# ${input.fileName || "Document"}`, "", "Extracted from the PDF text layer — no OCR, no guessing.", ""];

  for (const page of input.pages) {
    out.push(`## Page ${page.page}`, "");
    if (page.layout.fields.length) {
      out.push("### Key values", "", "| Field | Value |", "| --- | --- |");
      for (const field of page.layout.fields) {
        out.push(`| ${escapeCell(field.label)} | ${escapeCell(field.value)} |`);
      }
      out.push("");
    }
    page.layout.tables.forEach((table, index) => {
      const rows = matrix(table);
      if (!rows.length) return;
      const width = Math.max(...rows.map((row) => row.length));
      const header = hasHeaderText(table) ? rows[0] : Array.from({ length: width }, (_, i) => `col ${i + 1}`);
      const body = hasHeaderText(table) ? rows.slice(1) : rows;
      out.push(`### Table ${index + 1}`, "");
      out.push(`| ${header.map(escapeCell).join(" | ")} |`);
      out.push(`| ${header.map(() => "---").join(" | ")} |`);
      for (const row of body) {
        const padded = Array.from({ length: width }, (_, i) => escapeCell(row[i] ?? ""));
        out.push(`| ${padded.join(" | ")} |`);
      }
      out.push("");
    });
    if (page.layout.lines.length) {
      out.push("<details><summary>Text lines</summary>", "", "```");
      out.push(...page.layout.lines);
      out.push("```", "", "</details>", "");
    }
  }

  download(new Blob([out.join("\n")], { type: "text/markdown" }), `doc-${stamp(Date.now())}.md`);
}
