import "server-only";
import ExcelJS from "exceljs";

export type ColType = "text" | "date" | "datetime" | "money" | "number" | "bool" | "rate";
export type Column<R> = {
  header: string;
  width?: number;
  type?: ColType;
  /** add a SUM() formula for this column in the totals row */
  total?: boolean;
  value: (row: R) => unknown;
};

export type SheetSpec<R> = {
  name: string;
  title: string;
  subtitle?: string;
  columns: Column<R>[];
  rows: R[];
  note?: string;
};

const GOLD = "FF9C7B3C";
const INK = "FF1F1F1F";
const HEADER_FILL = "FFF3EEE3";
const BORDER = { style: "thin" as const, color: { argb: "FFE2DCCF" } };

const FMT: Record<ColType, string | undefined> = {
  text: undefined,
  date: "yyyy-mm-dd",
  datetime: "yyyy-mm-dd hh:mm",
  money: "#,##0.00;[Red]-#,##0.00",
  number: "#,##0",
  rate: "0.000000",
  bool: undefined,
};

function toCell(v: unknown, type: ColType = "text") {
  if (v === null || v === undefined || v === "") return null;
  if (type === "date" || type === "datetime") {
    const s = String(v);
    // date-only strings are calendar dates: keep them as UTC midnight so Excel shows the same day
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : new Date(s);
    return isNaN(d.getTime()) ? s : d;
  }
  if (type === "money" || type === "number" || type === "rate") {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  }
  if (type === "bool") return v ? "Yes" : "No";
  return String(v);
}

function colLetter(n: number) {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Adds a formatted table sheet: title, subtitle, header row with autofilter, frozen panes, typed cells, SUM totals. */
export function addTableSheet<R>(wb: ExcelJS.Workbook, spec: SheetSpec<R>) {
  const ws = wb.addWorksheet(spec.name.slice(0, 31), { views: [{ state: "frozen", ySplit: 4 }], properties: { defaultRowHeight: 18 } });
  const ncol = Math.max(spec.columns.length, 1);
  ws.getCell(1, 1).value = spec.title;
  ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: INK } };
  ws.getCell(2, 1).value = spec.subtitle ?? "";
  ws.getCell(2, 1).font = { size: 10, color: { argb: "FF6B6A66" } };
  if (ncol > 1) {
    ws.mergeCells(1, 1, 1, ncol);
    ws.mergeCells(2, 1, 2, ncol);
  }
  const header = ws.getRow(4);
  spec.columns.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: INK } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    cell.border = { bottom: { style: "medium", color: { argb: GOLD } } };
    cell.alignment = { vertical: "middle", wrapText: true };
    ws.getColumn(i + 1).width = c.width ?? (c.type === "money" ? 14 : c.type === "date" ? 12 : 18);
    const fmt = FMT[c.type ?? "text"];
    if (fmt) ws.getColumn(i + 1).numFmt = fmt;
    if (c.type === "money" || c.type === "number" || c.type === "rate") ws.getColumn(i + 1).alignment = { horizontal: "right" };
  });
  header.height = 22;

  const first = 5;
  spec.rows.forEach((r, ri) => {
    const row = ws.getRow(first + ri);
    spec.columns.forEach((c, ci) => {
      const cell = row.getCell(ci + 1);
      cell.value = toCell(c.value(r), c.type) as ExcelJS.CellValue;
      cell.border = { bottom: BORDER };
    });
  });
  const last = first + spec.rows.length - 1;

  if (spec.columns.some((c) => c.total)) {
    const tr = ws.getRow(last + 2);
    tr.getCell(1).value = "Total";
    tr.getCell(1).font = { bold: true };
    spec.columns.forEach((c, ci) => {
      if (!c.total) return;
      const L = colLetter(ci + 1);
      const cell = tr.getCell(ci + 1);
      cell.value = spec.rows.length ? { formula: `SUBTOTAL(9,${L}${first}:${L}${last})` } : 0;
      cell.font = { bold: true };
      cell.numFmt = FMT[c.type ?? "money"] ?? FMT.money!;
      cell.border = { top: { style: "thin", color: { argb: INK } }, bottom: { style: "double", color: { argb: INK } } };
    });
  }
  if (spec.rows.length === 0) {
    ws.getCell(first, 1).value = "No records for this selection.";
    ws.getCell(first, 1).font = { italic: true, color: { argb: "FF6B6A66" } };
  } else {
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: ncol } };
  }
  if (spec.note) {
    const nr = (spec.rows.length ? last : first) + (spec.columns.some((c) => c.total) ? 4 : 2);
    ws.getCell(nr, 1).value = spec.note;
    ws.getCell(nr, 1).font = { italic: true, size: 9, color: { argb: "FF6B6A66" } };
  }
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  return ws;
}

export type KV = { label: string; value: unknown; type?: ColType; bold?: boolean; formula?: string; indent?: number; section?: boolean };

/** A two-column statement sheet (summary / P&L). Supports formulas that reference other rows by label via {label} placeholders. */
export function addStatementSheet(wb: ExcelJS.Workbook, name: string, title: string, subtitle: string, lines: KV[], note?: string) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  ws.getColumn(1).width = 48;
  ws.getColumn(2).width = 20;
  ws.getCell(1, 1).value = title;
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.getCell(2, 1).value = subtitle;
  ws.getCell(2, 1).font = { size: 10, color: { argb: "FF6B6A66" } };
  const rowOf = new Map<string, number>();
  let r = 4;
  for (const l of lines) {
    rowOf.set(l.label, r);
    const a = ws.getCell(r, 1);
    const b = ws.getCell(r, 2);
    a.value = l.label;
    a.alignment = { indent: l.indent ?? 0 };
    if (l.section) {
      a.font = { bold: true, color: { argb: GOLD } };
      a.border = { bottom: { style: "thin", color: { argb: GOLD } } };
    } else {
      if (l.formula) {
        b.value = { formula: l.formula.replace(/\{([^}]+)\}/g, (_, lab: string) => `B${rowOf.get(lab) ?? 0}`) };
      } else {
        b.value = toCell(l.value, l.type ?? "money") as ExcelJS.CellValue;
      }
      const fmt = FMT[l.type ?? "money"];
      if (fmt) b.numFmt = fmt;
      b.alignment = { horizontal: "right" };
      if (l.bold) {
        a.font = { bold: true };
        b.font = { bold: true };
        b.border = { top: { style: "thin" }, bottom: { style: "double" } };
      }
    }
    r++;
  }
  if (note) {
    ws.getCell(r + 1, 1).value = note;
    ws.getCell(r + 1, 1).font = { italic: true, size: 9, color: { argb: "FF6B6A66" } };
  }
  return { ws, rowOf };
}

export function newWorkbook() {
  const wb = new ExcelJS.Workbook();
  wb.creator = "DK Healing AI Office";
  wb.created = new Date();
  return wb;
}

export async function workbookBuffer(wb: ExcelJS.Workbook) {
  return Buffer.from(await wb.xlsx.writeBuffer());
}
