import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getAccounts, getPeople, getRefData } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { isFinance } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { ExpenseForm } from "../../expense-form";

export default async function EditExpensePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mode?: string }> }) {
  const { id } = await params;
  const { mode } = await searchParams;
  const s = await requireSession();
  const { t } = await getT();
  const supabase = await createClient();
  const { data: e } = await supabase.from("expenses").select("*").eq("id", id).single();
  if (!e) notFound();
  const fin = isFinance(s.role);
  const [ref, people, accounts] = await Promise.all([getRefData(), fin ? getPeople() : Promise.resolve([]), fin ? getAccounts() : Promise.resolve([])]);
  const correct = mode === "correct" && fin;
  return (
    <div>
      <PageHeader title={`${correct ? t("exp.correction") : t("common.edit")} · ${e.ref_no}`} description={correct ? "The original will be voided and kept; a new corrected record is created and linked to it." : undefined} />
      <ExpenseForm mode={correct ? "correct" : "edit"} id={id} isFinance={fin} userId={s.userId}
        refData={{ categories: ref.categories, currencies: ref.currencies, latestRates: ref.latestRates, people: people.filter((p) => p.is_active), accounts }}
        initial={{
          transaction_date: e.transaction_date, vendor_name: e.vendor_name, category_id: e.category_id ?? "", description: e.description ?? "", currency: e.currency,
          original_amount: String(e.original_amount), exchange_rate: String(e.exchange_rate), tax_amount: String(e.tax_amount), receipt_number: e.receipt_number ?? "",
          invoice_number: e.invoice_number ?? "", payment_method: e.payment_method ?? "", funding_source: e.funding_source as "company" | "personal",
          paid_by: e.paid_by ?? "", payment_account_id: e.payment_account_id ?? "", related_project: e.related_project ?? "",
        }} />
    </div>
  );
}
