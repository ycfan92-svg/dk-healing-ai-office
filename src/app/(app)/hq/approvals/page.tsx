import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { APPROVAL_CATEGORY, isoAgo, lbl } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AgentChip, HqNotInstalled, hqPage } from "../hq-ui";
import { DecideButtons, NewApprovalButton } from "./approval-actions";

export const metadata = { title: "Approval Centre" };

export default async function ApprovalsPage() {
  const { s, loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const supabase = await createClient();
  const [pending, history, agents, exp, claims, supplier] = await Promise.all([
    supabase.from("hq_approval_requests").select("*, hq_tasks(id, ref_no, title)").eq("status", "pending").order("created_at"),
    supabase.from("hq_approval_requests").select("id, ref_no, title, category, status, amount_myr, decision_note, decided_at, task_id").neq("status", "pending").order("decided_at", { ascending: false }).limit(20),
    supabase.from("ai_agents").select("id, name, avatar, avatar_color"),
    supabase.from("expenses").select("id", { count: "exact", head: true }).eq("status", "pending_approval").is("claim_id", null),
    supabase.from("claims").select("id", { count: "exact", head: true }).eq("status", "pending_approval"),
    supabase.from("supplier_invoices").select("id", { count: "exact", head: true }).in("payment_status", ["unpaid", "partially_paid"]).lte("due_date", isoAgo(-7 * 86400_000).slice(0, 10)),
  ]);
  const agentById = new Map((agents.data ?? []).map((a) => [a.id, a]));
  const isOwner = can(s.role, "hq.manage");

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title={T("审批中心", "Approval centre")} description={T("L4 事项（付款、退款、采购、调价、折扣、发布营销、修改权限等）必须由 Founder 明确批准。拒绝后相关任务立即停止。", "Level-4 actions (payments, refunds, purchases, price changes, discounts, marketing releases, permission changes…) need explicit Founder approval. Rejection stops the related task.")}
        actions={<NewApprovalButton loc={loc} />} />

      <Card>
        <CardHeader title={T("现有财务审批", "Existing finance approvals")} description={T("沿用现有财务模块的审批流程（不重复建立）。", "Handled by the existing finance workflows (not duplicated).")} />
        <CardBody className="divide-y divide-border p-0">
          <FinRow href="/expenses?status=pending_approval" label={T("支出等待批准", "Expenses to approve")} n={exp.count ?? 0} />
          <FinRow href="/claims?status=pending_approval" label={T("报销等待批准", "Claims to approve")} n={claims.count ?? 0} />
          <FinRow href="/supplier-invoices?status=due" label={T("7 天内到期的供应商发票（付款需人工）", "Supplier bills due in 7 days (pay manually)")} n={supplier.count ?? 0} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={T(`等待 Founder 决定（${pending.data?.length ?? 0}）`, `Waiting for the Founder (${pending.data?.length ?? 0})`)} />
        <CardBody className="space-y-4">
          {(pending.data ?? []).length === 0 && <p className="py-4 text-center text-sm text-muted">{T("没有待审批事项。", "Nothing waiting.")}</p>}
          {(pending.data ?? []).map((a) => {
            const task = a.hq_tasks as { id: string; ref_no: string; title: string } | null;
            return (
              <div key={a.id} className="rounded-xl border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{a.title}</p>
                    <p className="mt-1 text-xs text-muted">{a.ref_no} · {lbl(loc, APPROVAL_CATEGORY, a.category)}{a.amount_myr ? ` · ${formatMoney(a.amount_myr)}` : ""} · {formatDateTime(a.created_at)}</p>
                    {a.details && <p className="mt-2 whitespace-pre-line text-sm">{a.details}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                      {a.requested_by_agent_id && <span className="flex items-center gap-1">{T("提交：", "From: ")}<AgentChip a={agentById.get(a.requested_by_agent_id)} /></span>}
                      {task && <Link href={`/hq/tasks/${task.id}`} className="text-gold hover:underline">{task.ref_no} {task.title}</Link>}
                    </div>
                  </div>
                  {isOwner ? <DecideButtons loc={loc} id={a.id} /> : <Badge tone="warning">{T("等待 Founder", "Waiting for Founder")}</Badge>}
                </div>
              </div>
            );
          })}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={T("审批记录", "Decision history")} />
        <CardBody className="space-y-2 text-sm">
          {(history.data ?? []).length === 0 && <p className="text-muted">—</p>}
          {(history.data ?? []).map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2">
              <Badge tone={a.status === "approved" ? "success" : a.status === "rejected" ? "danger" : "neutral"}>{a.status === "approved" ? T("已批准", "Approved") : a.status === "rejected" ? T("已拒绝", "Rejected") : T("已取消", "Cancelled")}</Badge>
              <span className="font-mono text-xs text-muted">{a.ref_no}</span>
              {a.task_id ? <Link href={`/hq/tasks/${a.task_id}`} className="hover:text-gold">{a.title}</Link> : <span>{a.title}</span>}
              <span className="text-xs text-muted">{formatDateTime(a.decided_at)}{a.decision_note ? ` · ${a.decision_note}` : ""}</span>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}

function FinRow({ href, label, n }: { href: string; label: string; n: number }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2/60">
      <span className={`min-w-8 rounded-full px-2 py-0.5 text-center text-xs font-semibold ${n ? "bg-warning-soft text-warning" : "bg-surface-2 text-muted"}`}>{n}</span>
      <span className="flex-1">{label}</span><ChevronRight className="size-4 text-muted" />
    </Link>
  );
}
