import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const getRefData = cache(async () => {
  const supabase = await createClient();
  const [cats, curr, units, rates] = await Promise.all([
    supabase.from("expense_categories").select("id, name, name_zh, account_code, is_active, sort_order").order("sort_order"),
    supabase.from("currencies").select("code, name, symbol").eq("is_active", true).order("sort_order"),
    supabase.from("business_units").select("id, name, name_zh, is_active").order("sort_order"),
    supabase.from("exchange_rates").select("currency, rate_to_myr, effective_date").order("effective_date", { ascending: false }).limit(500),
  ]);
  const latestRates: Record<string, { rate: number; date: string }> = {};
  for (const r of rates.data ?? []) if (!latestRates[r.currency]) latestRates[r.currency] = { rate: Number(r.rate_to_myr), date: r.effective_date };
  return {
    categories: cats.data ?? [],
    currencies: curr.data ?? [],
    businessUnits: units.data ?? [],
    latestRates,
  };
});

export const getAccounts = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from("financial_accounts").select("id, name, account_type, currency, is_active").eq("is_active", true).order("name");
  return data ?? [];
});

export const getPeople = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, full_name, email, role, department, is_director, is_active").order("full_name");
  return data ?? [];
});

export const PAGE_SIZE = 50;
export function pageRange(page: number) {
  const p = Math.max(1, page || 1);
  return { from: (p - 1) * PAGE_SIZE, to: p * PAGE_SIZE - 1, page: p };
}
