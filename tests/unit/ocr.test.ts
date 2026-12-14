import { describe, expect, it } from "vitest";
import { postValidate } from "@/lib/ocr";

const base = {
  merchant_name: "Kedai ABC", merchant_registration_no: null, merchant_tax_id: null, transaction_date: "2026-01-10", currency: "RM",
  total_amount: 50, tax_amount: 3, receipt_number: "R1", invoice_number: null, payment_method: null,
  items: [], suggested_category: null, uncertain_fields: [] as string[], notes: null, document_type: "receipt",
} as unknown as Parameters<typeof postValidate>[0];

describe("OCR post-validation (never invents data; flags doubt)", () => {
  it("normalises RM to MYR", () => {
    expect(postValidate(base, new Date(2026, 0, 20)).extraction.currency).toBe("MYR");
  });
  it("flags missing amount instead of guessing", () => {
    const r = postValidate({ ...base, total_amount: null } as typeof base, new Date(2026, 0, 20));
    expect(r.extraction.total_amount).toBeNull();
    expect(r.uncertain).toContain("total_amount");
  });
  it("flags future and malformed dates", () => {
    expect(postValidate({ ...base, transaction_date: "2030-01-01" } as typeof base, new Date(2026, 0, 20)).uncertain).toContain("transaction_date");
    const bad = postValidate({ ...base, transaction_date: "10/01/2026" } as typeof base, new Date(2026, 0, 20));
    expect(bad.extraction.transaction_date).toBeNull();
  });
  it("flags tax above total", () => {
    expect(postValidate({ ...base, tax_amount: 80 } as typeof base, new Date(2026, 0, 20)).uncertain).toContain("tax_amount");
  });
  it("flags totals that do not reconcile with line items", () => {
    const r = postValidate({ ...base, items: [{ description: "a", amount: 10 }, { description: "b", amount: 10 }] } as unknown as typeof base, new Date(2026, 0, 20));
    expect(r.uncertain).toContain("total_amount");
  });
  it("a clean receipt has no uncertain fields", () => {
    expect(postValidate(base, new Date(2026, 0, 20)).uncertain).toEqual([]);
  });
});
