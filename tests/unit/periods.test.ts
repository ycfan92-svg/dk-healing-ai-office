import { describe, expect, it } from "vitest";
import { monthRange, resolvePeriod } from "@/lib/periods";

const today = new Date(2026, 1, 14); // 14 Feb 2026

describe("periods", () => {
  it("resolves this/last month", () => {
    expect(resolvePeriod("this_month", undefined, undefined, today)).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(resolvePeriod("last_month", undefined, undefined, today)).toMatchObject({ from: "2026-01-01", to: "2026-01-31" });
  });
  it("resolves quarter and year", () => {
    expect(resolvePeriod("this_quarter", undefined, undefined, today)).toMatchObject({ from: "2026-01-01", to: "2026-03-31" });
    expect(resolvePeriod("this_year", undefined, undefined, today)).toMatchObject({ from: "2026-01-01", to: "2026-12-31" });
  });
  it("accepts a valid custom range and rejects an inverted one", () => {
    expect(resolvePeriod("custom", "2026-01-05", "2026-01-20", today)).toMatchObject({ key: "custom", from: "2026-01-05", to: "2026-01-20" });
    expect(resolvePeriod("custom", "2026-03-01", "2026-01-01", today).key).toBe("this_month");
  });
  it("handles leap February", () => {
    expect(monthRange(2028, 2)).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});
