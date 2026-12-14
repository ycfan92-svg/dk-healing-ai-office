import { endOfMonth, endOfQuarter, endOfYear, format, startOfMonth, startOfQuarter, startOfYear, subMonths, parseISO, isValid } from "date-fns";

export type PeriodKey = "this_month" | "last_month" | "this_quarter" | "this_year" | "custom";

/** "Today" in Malaysia (UTC+8), independent of server timezone. */
export function myToday(): Date {
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utc + 8 * 3600000);
}

export const iso = (d: Date) => format(d, "yyyy-MM-dd");

export function resolvePeriod(key: string | undefined, from?: string, to?: string, today = myToday()) {
  const k = (key ?? "this_month") as PeriodKey;
  switch (k) {
    case "last_month": {
      const d = subMonths(today, 1);
      return { key: k, from: iso(startOfMonth(d)), to: iso(endOfMonth(d)) };
    }
    case "this_quarter":
      return { key: k, from: iso(startOfQuarter(today)), to: iso(endOfQuarter(today)) };
    case "this_year":
      return { key: k, from: iso(startOfYear(today)), to: iso(endOfYear(today)) };
    case "custom": {
      const f = from ? parseISO(from) : null;
      const t = to ? parseISO(to) : null;
      if (f && t && isValid(f) && isValid(t) && f <= t) return { key: k, from: iso(f), to: iso(t) };
      return { key: "this_month" as PeriodKey, from: iso(startOfMonth(today)), to: iso(endOfMonth(today)) };
    }
    default:
      return { key: "this_month" as PeriodKey, from: iso(startOfMonth(today)), to: iso(endOfMonth(today)) };
  }
}

export function monthRange(year: number, month: number) {
  const d = new Date(year, month - 1, 1);
  return { from: iso(startOfMonth(d)), to: iso(endOfMonth(d)) };
}
