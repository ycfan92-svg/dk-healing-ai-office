import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { can, isFinance } from "@/lib/permissions";
import { myToday, iso } from "@/lib/periods";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";

export const metadata = { title: "Tasks" };

type Task = { key: string; n: number; href: string; tone?: "warning" | "danger" };

/** Tasks are derived live from the records that need someone's action — nothing to keep in sync. */
export default async function TasksPage() {
  const s = await requireSession();
  const { t } = await getT();
  const supabase = await createClient();
  const today = iso(myToday());
  const soon = iso(new Date(myToday().getTime() + 7 * 86400_000));
  const cnt = async (p: PromiseLike<{ count: number | null }>) => (await p).count ?? 0;
  const head = { count: "exact" as const, head: true };
  const tasks: Task[] = [];

  // everyone: own drafts / returned items
  tasks.push(
    { key: "task.my_drafts", n: await cnt(supabase.from("expenses").select("id", head).eq("created_by", s.userId).eq("status", "draft")), href: "/expenses?status=draft" },
    { key: "task.my_rejected", n: await cnt(supabase.from("expenses").select("id", head).eq("created_by", s.userId).eq("status", "rejected")), href: "/expenses?status=rejected", tone: "warning" },
    { key: "task.my_claims_returned", n: await cnt(supabase.from("claims").select("id", head).eq("claimant_id", s.userId).in("status", ["returned_for_amendment", "missing_documents"])), href: "/claims?status=returned_for_amendment", tone: "warning" },
    { key: "task.my_missing_receipts", n: await cnt(supabase.from("expenses").select("id", head).eq("created_by", s.userId).eq("receipt_missing", true).not("status", "in", "(void,rejected)")), href: "/expenses?receipt=missing" },
  );
  if (isFinance(s.role)) {
    tasks.push(
      { key: "task.approve_expenses", n: await cnt(supabase.from("expenses").select("id", head).eq("status", "pending_approval").is("claim_id", null)), href: "/expenses?status=pending_approval", tone: "warning" },
      { key: "task.approve_claims", n: await cnt(supabase.from("claims").select("id", head).eq("status", "pending_approval")), href: "/claims?status=pending_approval", tone: "warning" },
      { key: "task.pay_claims", n: await cnt(supabase.from("claims").select("id", head).in("status", ["approved", "sent_to_accountant", "processing_payment"])), href: "/claims?status=approved" },
      { key: "task.overdue_invoices", n: await cnt(supabase.from("sales_invoices").select("id", head).in("status", ["issued", "unpaid", "partially_paid"]).lt("due_date", today)), href: "/sales-invoices?status=overdue", tone: "danger" },
      { key: "task.supplier_due", n: await cnt(supabase.from("supplier_invoices").select("id", head).in("payment_status", ["unpaid", "partially_paid"]).lte("due_date", soon)), href: "/supplier-invoices?status=due", tone: "warning" },
      { key: "task.unsent_accountant", n: await cnt(supabase.from("expenses").select("id", head).eq("status", "approved").eq("accounting_status", "not_sent")), href: "/accountant/send" },
      { key: "task.accountant_requests", n: await cnt(supabase.from("accountant_requests").select("id", head).eq("status", "open")), href: "/accountant?tab=requests", tone: "warning" },
      { key: "task.unmatched_bank", n: await cnt(supabase.from("bank_transactions").select("id", head).eq("match_status", "unmatched").eq("is_void", false)), href: "/bank?match=unmatched" },
    );
  }
  if (s.role === "accountant") {
    tasks.push(
      { key: "task.packages_new", n: await cnt(supabase.from("accountant_submissions").select("id", head).eq("status", "sent")), href: "/accountant" },
      { key: "task.review_queue", n: await cnt(supabase.from("expenses").select("id", head).in("accounting_status", ["pending_review", "query"])), href: "/accountant?tab=review" },
    );
  }
  if (can(s.role, "customers.manage") && s.role === "customer_service") {
    tasks.push({ key: "task.overdue_invoices", n: await cnt(supabase.from("sales_invoices").select("id", head).in("status", ["issued", "unpaid", "partially_paid"]).lt("due_date", today)), href: "/sales-invoices?status=overdue" });
  }
  const open = tasks.filter((x) => x.n > 0);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("nav.tasks")} description={t("task.subtitle")} />
      <Card>
        <CardBody className="divide-y divide-border p-0">
          {open.length === 0 && <p className="p-6 text-center text-sm text-muted">{t("task.none")}</p>}
          {open.map((x) => (
            <Link key={x.key} href={x.href} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2/60">
              <span className={`min-w-8 rounded-full px-2 py-0.5 text-center text-xs font-semibold ${x.tone === "danger" ? "bg-danger-soft text-danger" : x.tone === "warning" ? "bg-warning-soft text-warning" : "bg-surface-2"}`}>{x.n}</span>
              <span className="flex-1 text-sm">{t(x.key)}</span>
              <ChevronRight className="size-4 text-muted" />
            </Link>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
