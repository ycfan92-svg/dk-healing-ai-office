import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { addStatementSheet, addTableSheet, newWorkbook, workbookBuffer } from "@/lib/exports/excel";

describe("Excel builder", () => {
  it("writes typed cells, SUBTOTAL totals, autofilter and frozen header", async () => {
    const wb = newWorkbook();
    addTableSheet(wb, {
      name: "Expenses", title: "Expense Report", subtitle: "test",
      columns: [
        { header: "Ref", value: (r: { ref: string; d: string; a: number }) => r.ref },
        { header: "Date", type: "date", value: (r) => r.d },
        { header: "Amount", type: "money", total: true, value: (r) => r.a },
      ],
      rows: [{ ref: "DK-EXP-1", d: "2026-01-05", a: 10.5 }, { ref: "DK-EXP-2", d: "2026-01-06", a: 4.5 }],
    });
    const back = new ExcelJS.Workbook();
    await back.xlsx.load((await workbookBuffer(wb)) as unknown as ArrayBuffer);
    const ws = back.getWorksheet("Expenses")!;
    expect(ws.getCell("A4").value).toBe("Ref");
    expect(ws.getCell("B5").value).toBeInstanceOf(Date);
    expect((ws.getCell("B5").value as Date).toISOString().slice(0, 10)).toBe("2026-01-05");
    expect(ws.getCell("C5").value).toBe(10.5);
    expect(ws.getCell("C5").numFmt).toContain("#,##0.00");
    expect((ws.getCell("C8").value as { formula: string }).formula).toBe("SUBTOTAL(9,C5:C6)");
    expect(ws.autoFilter).toBeTruthy();
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 4 });
  });
  it("statement formulas reference rows by label", async () => {
    const wb = newWorkbook();
    addStatementSheet(wb, "P&L", "P&L", "", [
      { label: "Revenue", value: 100 }, { label: "Expenses", value: 40 }, { label: "Net", value: null, formula: "{Revenue}-{Expenses}" },
    ]);
    const back = new ExcelJS.Workbook();
    await back.xlsx.load((await workbookBuffer(wb)) as unknown as ArrayBuffer);
    expect((back.getWorksheet("P&L")!.getCell("B6").value as { formula: string }).formula).toBe("B4-B5");
  });
});
