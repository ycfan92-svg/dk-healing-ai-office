export const BASE_CURRENCY = "MYR";
export const CURRENCY_SYMBOLS: Record<string, string> = {
  MYR: "RM", SGD: "S$", CNY: "¥", USD: "US$", GBP: "£", EUR: "€", HKD: "HK$", TWD: "NT$", AUD: "A$", THB: "฿", JPY: "¥",
};

export function formatMoney(amount: number | string | null | undefined, currency = BASE_CURRENCY, opts?: { compact?: boolean }) {
  const n = typeof amount === "string" ? Number(amount) : amount ?? 0;
  const decimals = currency === "JPY" ? 0 : 2;
  const formatted = new Intl.NumberFormat("en-MY", {
    minimumFractionDigits: opts?.compact ? 0 : decimals,
    maximumFractionDigits: opts?.compact ? 1 : decimals,
    notation: opts?.compact ? "compact" : "standard",
  }).format(Number.isFinite(n) ? n : 0);
  return `${currency} ${formatted}`;
}

/** Round half away from zero to 2 decimals (matches Postgres round()). */
export function round2(n: number) {
  if (!Number.isFinite(n)) return 0;
  // decimal-string shifting avoids binary float errors (e.g. 1.005 * 100 = 100.49999…)
  const shifted = Math.round(Number(`${Math.abs(n)}e2`));
  return Math.sign(n) * Number(`${shifted}e-2`) || 0;
}

export function toMyr(amount: number, rate: number, currency: string) {
  return currency === BASE_CURRENCY ? round2(amount) : round2(amount * rate);
}

export function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}
