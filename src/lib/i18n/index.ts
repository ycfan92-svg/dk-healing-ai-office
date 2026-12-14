import { en, type DictKey } from "./en";
import { zh } from "./zh";

export type Locale = "en" | "zh";
export type { DictKey };
export const LOCALES: Locale[] = ["en", "zh"];

export function getDictionary(locale: Locale): Record<string, string> {
  return locale === "zh" ? { ...en, ...zh } : { ...en };
}

export function translate(dict: Record<string, string>, key: string, vars?: Record<string, string | number>) {
  let s = dict[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
