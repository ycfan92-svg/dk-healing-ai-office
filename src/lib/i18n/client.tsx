"use client";
import { createContext, useContext } from "react";
import { translate, type Locale } from "./index";

const I18nContext = createContext<{ locale: Locale; dict: Record<string, string> }>({ locale: "en", dict: {} });

export function I18nProvider({ locale, dict, children }: { locale: Locale; dict: Record<string, string>; children: React.ReactNode }) {
  return <I18nContext.Provider value={{ locale, dict }}>{children}</I18nContext.Provider>;
}

export function useT() {
  const { locale, dict } = useContext(I18nContext);
  return { locale, t: (key: string, vars?: Record<string, string | number>) => translate(dict, key, vars) };
}
