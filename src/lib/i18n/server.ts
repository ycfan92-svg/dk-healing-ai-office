import "server-only";
import { cookies } from "next/headers";
import { getDictionary, translate, type Locale } from "./index";

export async function getLocale(): Promise<Locale> {
  const c = await cookies();
  const v = c.get("locale")?.value;
  return v === "zh" ? "zh" : "en";
}

export async function getT() {
  const locale = await getLocale();
  const dict = getDictionary(locale);
  return { locale, dict, t: (key: string, vars?: Record<string, string | number>) => translate(dict, key, vars) };
}
