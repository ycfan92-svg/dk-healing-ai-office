import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { loadCompanyAssets } from "./common";
import { renderClaimPdf, renderInvoicePdf } from "./documents";

type DB = SupabaseClient<Database>;

/** Builds a claim PDF using whichever client is passed (user client => RLS applies). */
export async function buildClaimPdf(supabase: DB, id: string) {
  const { data: claim } = await supabase.from("claims").select("*").eq("id", id).single();
  if (!claim) return null;
  const [{ data: company }, { data: items }, { data: hist }] = await Promise.all([
    supabase.from("company_settings").select("*").eq("id", 1).single(),
    supabase.from("v_expenses").select("ref_no, transaction_date, vendor_name, category_name, description, currency, original_amount, amount_myr, receipt_missing").eq("claim_id", id).order("transaction_date"),
    supabase.from("claim_status_history").select("to_status, changed_at, note, profiles:changed_by(full_name)").eq("claim_id", id).order("changed_at"),
  ]);
  const { logo } = await loadCompanyAssets(company!);
  const buf = await renderClaimPdf({
    company: company!, claim, items: items ?? [], logo,
    history: (hist ?? []).map((h) => ({ to_status: h.to_status, changed_at: h.changed_at, note: h.note, name: (h.profiles as { full_name: string } | null)?.full_name ?? null })),
  });
  return { buf, name: `${claim.ref_no}.pdf` };
}

export async function buildInvoicePdf(supabase: DB, id: string) {
  const { data: inv } = await supabase.from("sales_invoices").select("*").eq("id", id).single();
  if (!inv) return null;
  const [{ data: company }, { data: items }, { data: payments }] = await Promise.all([
    supabase.from("company_settings").select("*").eq("id", 1).single(),
    supabase.from("sales_invoice_items").select("*").eq("invoice_id", id).order("position"),
    supabase.from("invoice_payments").select("*").eq("invoice_id", id).eq("is_void", false).order("payment_date"),
  ]);
  const { logo, qr } = await loadCompanyAssets(company!);
  const buf = await renderInvoicePdf({ company: company!, inv, items: items ?? [], logo, qr, payments: payments ?? [] });
  return { buf, name: `${inv.ref_no}.pdf` };
}
