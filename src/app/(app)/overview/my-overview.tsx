import Link from "next/link";
import { HandCoins, Plus, ScanLine } from "lucide-react";
import type { Session } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatMoney, num } from "@/lib/money";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import { Button } from "@/components/ui/button";

/** Overview for Employees / Customer Service: only their own data. */
export async function MyOverview({ session }: { session: Session }) {
  const { t, locale } = await getT();
  const supabase = await createClient();
  const zh = locale === "zh";
  if (!can(session.role, "expenses.create")) {
    const { count } = await supabase.from("sales_invoices").select("id", { count: "exact", head: true }).in("status", ["issued", "partially_paid"]);
    return (
      <div>
        <PageHeader title={`${zh ? "你好" : "Hello"}, ${session.profile.full_name}`} description={t(`role.${session.role}`)} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label={t("dash.outstanding_invoices")} value={String(count ?? 0)} href="/sales-invoices?status=outstanding" />
          <Stat label={t("nav.customers")} value="→" href="/customers" />
        </div>
      </div>
    );
  }
  const [{ data: mine }, { data: claims }] = await Promise.all([
    supabase.from("v_expenses").select("amount_myr, reimbursement_state, receipt_missing, status").eq("paid_by", session.userId).neq("status", "void"),
    supabase.from("claims").select("status, total_amount").eq("claimant_id", session.userId),
  ]);
  const unclaimed = (mine ?? []).filter((e) => e.reimbursement_state === "unclaimed" && e.status !== "rejected");
  const inProgress = (claims ?? []).filter((c) => ["pending_approval", "approved", "sent_to_accountant", "processing_payment", "returned_for_amendment", "missing_documents"].includes(c.status));
  const missing = (mine ?? []).filter((e) => e.receipt_missing).length;
  return (
    <div>
      <PageHeader
        title={`${zh ? "你好" : "Hello"}, ${session.profile.full_name}`}
        description={t(`role.${session.role}`)}
        actions={<><Button asChild variant="outline"><Link href="/scanner"><ScanLine />{t("nav.scan")}</Link></Button><Button asChild><Link href="/expenses/new"><Plus />{t("exp.add")}</Link></Button></>}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={zh ? "尚未报销" : "Not yet claimed"} value={formatMoney(unclaimed.reduce((a, e) => a + num(e.amount_myr), 0))} sub={t("dash.records", { count: unclaimed.length })} href="/claims/new" />
        <Stat label={zh ? "报销进行中" : "Claims in progress"} value={formatMoney(inProgress.reduce((a, c) => a + num(c.total_amount), 0))} sub={t("dash.records", { count: inProgress.length })} href="/claims" />
        <Stat label={t("dash.missing_receipts")} value={String(missing)} href="/expenses?receipt=missing" tone={missing ? "warning" : undefined} />
      </div>
      <div className="mt-6"><Button asChild variant="outline"><Link href="/claims/new"><HandCoins />{t("clm.new")}</Link></Button></div>
    </div>
  );
}
