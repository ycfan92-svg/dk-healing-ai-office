import { describe, expect, it } from "vitest";
import { formatMoney, num, round2, toMyr } from "@/lib/money";

describe("money", () => {
  it("rounds half away from zero like Postgres", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
    expect(round2(2.675)).toBe(2.68);
  });
  it("converts to MYR only for foreign currency", () => {
    expect(toMyr(100, 3.3, "MYR")).toBe(100);
    expect(toMyr(100, 3.4567, "SGD")).toBe(345.67);
  });
  it("formats with currency code", () => {
    expect(formatMoney(1234.5)).toBe("MYR 1,234.50");
    expect(formatMoney("10", "SGD")).toBe("SGD 10.00");
    expect(formatMoney(null)).toBe("MYR 0.00");
  });
  it("num() never returns NaN", () => {
    expect(num("abc")).toBe(0);
    expect(num(undefined)).toBe(0);
    expect(num("12.5")).toBe(12.5);
  });
});
