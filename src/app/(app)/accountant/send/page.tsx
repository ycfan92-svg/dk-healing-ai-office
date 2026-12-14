import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { emailConfigured } from "@/lib/email";
import { num } from "@/lib/money";
import { myToday } from "@/lib/periods";
import { format, subMonths } from "date-fns";
import { PageHeader } from "@/components/ui/page-header";
import { SendWizard, type Selectable } from "./send-wizard";

export const metadata = { title: "Send to Accountant" };

export default async function SendPage() {
  await requireCapability("accountant.send");
  const { t } = await getT();
  const supabase = await createClient();
  const [acc, ex, cl, si, su] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email").eq("role", "accountant").eq("is_active", true).order("full_name"),
    supabase.from("expenses").select("id, ref_no, transaction_date, vendor_name, amount_myr").eq("status", "approved").eq("accounting_status", "not_sent").order("transaction_date", { ascending: false }).limit(300),
    supabase.from("claims").select("id, ref_no, period_end, claimant_name, total_amount").in("status", ["approved", "processing_payment", "reimbursed", "closed"]).eq("accounting_status", "not_sent").order("period_end", { ascending: false }).limit(300),
    supabase.from("sales_invoices").select("id, ref_no, invoice_date, customer_name, total_myr").neq("status", "draft").eq("accounting_status", "not_sent").order("invoice_date", { ascending: false }).limit(300),
    supabase.from("supplier_invoices").select("id, ref_no, invoice_date, supplier_name, total_myr").eq("accounting_status", "not_sent").order("invoice_date", { ascending: false }).limit(300),
  ]);
  const selectable: Selectable[] = [
    ...(ex.data ?? []).map((r) => ({ type: "expense" as const, id: r.id, ref: r.ref_no ?? "", date: r.transaction_date, party: r.vendor_name, amount: num(r.amount_myr) })),
    ...(cl.data ?? []).map((r) => ({ type: "claim" as const, id: r.id, ref: r.ref_no ?? "", date: r.period_end ?? "", party: r.claimant_name ?? "", amount: num(r.total_amount) })),
    ...(si.data ?? []).map((r) => ({ type: "sales_invoice" as const, id: r.id, ref: r.ref_no ?? "", date: r.invoice_date, party: r.customer_name, amount: num(r.total_myr) })),
    ...(su.data ?? []).map((r) => ({ type: "supplier_invoice" as const, id: r.id, ref: r.ref_no ?? "", date: r.invoice_date, party: r.supplier_name, amount: num(r.total_myr) })),
  ];
  const last = subMonths(myToday(), 1);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("acc.send")} description={t("acc.no_auto_send")} />
      <SendWizard accountants={acc.data ?? []} selectable={selectable} emailReady={emailConfigured()} defaultMonth={format(last, "yyyy-MM")} />
    </div>
  );
}
