import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getPeople } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { isFinance } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { ClaimBuilder } from "./claim-builder";

export const metadata = { title: "New Claim" };

export default async function NewClaimPage({ searchParams }: { searchParams: Promise<{ claimant?: string }> }) {
  const s = await requireCapability("claims.create");
  const { t } = await getT();
  const sp = await searchParams;
  const fin = isFinance(s.role);
  const claimantId = fin && sp.claimant ? sp.claimant : s.userId;
  const supabase = await createClient();
  const [{ data: expenses }, { data: profile }, people] = await Promise.all([
    supabase.from("v_expenses").select("id, ref_no, transaction_date, vendor_name, category_name, description, currency, original_amount, amount_myr, receipt_missing, status")
      .eq("paid_by", claimantId).eq("funding_source", "personal").eq("reimbursement_state", "unclaimed").in("status", ["draft", "pending_approval", "approved", "rejected"])
      .order("transaction_date"),
    supabase.from("profiles").select("id, full_name, department, bank_name, bank_account_name, bank_account_number, is_director").eq("id", claimantId).single(),
    fin ? getPeople() : Promise.resolve([]),
  ]);
  return (
    <div>
      <PageHeader title={t("clm.new")} description={t("clm.subtitle")} />
      <ClaimBuilder
        expenses={(expenses ?? []).map((e) => ({ ...e, id: e.id!, amount_myr: Number(e.amount_myr), original_amount: Number(e.original_amount) }))}
        claimant={profile!}
        people={fin ? people.filter((p) => p.is_active && p.role !== "customer_service").map((p) => ({ id: p.id, name: p.full_name })) : []}
      />
    </div>
  );
}
