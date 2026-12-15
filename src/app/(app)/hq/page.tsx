import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, num } from "@/lib/money";
import { formatDateTime, myDateIso } from "@/lib/utils";
import { aiProviderConfigured } from "@/lib/hq/server";
import { agentState, lbl, priorityTone, PRIORITY, TASK_STATUS } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { Badge } from "@/components/ui/badge";
import { AgentChip, HqNotInstalled, hqPage } from "./hq-ui";
import { NovaBox } from "./nova-box";

export const metadata = { title: "CEO Command Centre" };

type Briefing = {
  yesterday_revenue: number; mtd_revenue: number; mtd_expenses: number; unassigned_revenue_mtd: number;
  divisions: { name: string; yesterday: number; mtd: number; target: number }[];
  action_required: Record<string, number>; team: Record<string, number>;
};

export default async function CommandCentre() {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const supabase = await createClient();
  const today = myDateIso();
  const monthStart = today.slice(0, 8) + "01";
  const dayStartIso = new Date(`${today}T00:00:00+08:00`).toISOString();

  const [perf, agentsRes, openRes, doneToday, failedRes, approvalsRes, expPending, claimsPending, eventsRes, briefRes, usageRes, unassignedRes] = await Promise.all([
    supabase.rpc("division_performance", { p_from: monthStart, p_to: today }),
    supabase.from("ai_agents").select("id, name, avatar, avatar_color, activation, is_npc"),
    supabase.from("hq_tasks").select("id, ref_no, title, status, priority, due_date, assignee_agent_id").not("status", "in", "(completed,cancelled,failed)").limit(1000),
    supabase.from("hq_tasks").select("id", { count: "exact", head: true }).eq("status", "completed").eq("auto_closed", false).gte("completed_at", dayStartIso),
    supabase.from("hq_tasks").select("id", { count: "exact", head: true }).eq("status", "failed"),
    supabase.from("hq_approval_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("expenses").select("id", { count: "exact", head: true }).eq("status", "pending_approval").is("claim_id", null),
    supabase.from("claims").select("id", { count: "exact", head: true }).eq("status", "pending_approval"),
    supabase.from("hq_task_events").select("id, kind, body, to_status, created_at, actor_agent_id, task_id, hq_tasks(ref_no, title)").order("created_at", { ascending: false }).limit(14),
    supabase.from("hq_briefings").select("title, content, created_at").eq("kind", "daily").order("for_date", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("hq_ai_usage_logs").select("cost_usd").gte("created_at", dayStartIso),
    supabase.from("income_records").select("amount_myr, business_units(division_id)").eq("is_void", false).gte("income_date", monthStart).lte("income_date", today),
  ]);
  const divisions = perf.data ?? [];
  const agents = agentsRes.data ?? [];
  const agentById = new Map(agents.map((a) => [a.id, a]));
  const open = openRes.data ?? [];
  const counts = new Map<string, Record<string, number>>();
  for (const t of open) if (t.assignee_agent_id) {
    const c = counts.get(t.assignee_agent_id) ?? {};
    c[t.status] = (c[t.status] ?? 0) + 1;
    counts.set(t.assignee_agent_id, c);
  }
  const states = agents.map((a) => agentState(a, counts.get(a.id)));
  const working = states.filter((s) => s === "working" || s === "reviewing").length;
  const standby = states.filter((s) => s === "standby").length;
  const active = agents.filter((a) => a.activation === "active" && !a.is_npc).length;
  const waitingApproval = open.filter((t) => t.status === "waiting_approval").length;
  const overdue = open.filter((t) => t.due_date && t.due_date < today).length;
  const rank: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
  const important = open.filter((t) => t.priority === "urgent" || t.priority === "high").sort((a, b) => rank[a.priority] - rank[b.priority]).slice(0, 6);
  const aiCostToday = (usageRes.data ?? []).reduce((a, r) => a + num(r.cost_usd), 0);
  const unassigned = (unassignedRes.data ?? []).filter((r) => !(r.business_units as { division_id: string | null } | null)?.division_id).reduce((a, r) => a + num(r.amount_myr), 0);
  const totals = divisions.reduce((a, d) => ({ rev: a.rev + num(d.revenue), exp: a.exp + num(d.expenses) }), { rev: 0, exp: 0 });
  const brief = briefRes.data?.content as Briefing | undefined;
  const aiConnected = aiProviderConfigured();

  return (
    <div className="space-y-6">
      <PageHeader title={T("CEO 指挥中心", "CEO Command Centre")}
        description={T("DK AI Headquarters · 所有数字都来自真实记录；未接入的服务显示「未接入」。", "DK AI Headquarters · every number comes from real records; unconnected services show Not Connected.")} />

      <NovaBox loc={loc} />

      {/* Business performance */}
      <Card>
        <CardHeader title={T("四大品牌 · 本月至今", "Business divisions · month to date")}
          description={T("收入 = 已入账收入（按收入类别归属品牌）；支出 = 已批准且标记了品牌的支出。", "Revenue = recorded income mapped by revenue category; expenses = approved expenses tagged to a division.")}
          action={<Link href="/hq/divisions" className="text-xs text-gold hover:underline">{T("管理品牌", "Manage")}</Link>} />
        <CardBody className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {divisions.map((d) => {
            const target = num(d.monthly_target_myr);
            const pct = target > 0 ? Math.min(100, Math.round((num(d.revenue) / target) * 100)) : null;
            return (
              <Link key={d.division_id} href={`/hq/divisions/${d.division_id}`} className="rounded-xl border border-border p-4 transition-colors hover:border-gold/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold"><span className="size-2.5 rounded-full" style={{ background: d.color }} />{d.name}</span>
                  {d.status !== "active" && <Badge tone="warning">{d.status}</Badge>}
                </div>
                <p className="mt-3 text-xl font-semibold tabular">{formatMoney(d.revenue)}</p>
                <p className="mt-1 text-xs text-muted">{T("支出", "Expenses")} {formatMoney(d.expenses)} · {T("利润", "Profit")} <span className={num(d.profit) < 0 ? "text-danger" : ""}>{formatMoney(d.profit)}</span></p>
                <p className="mt-1 text-xs text-muted">{T("客户", "Customers")} {d.customers} · {T("交易", "Transactions")} {d.revenue_count}</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2">{pct !== null && <div className="h-full rounded-full" style={{ width: `${pct}%`, background: d.color }} />}</div>
                <p className="mt-1 text-[11px] text-muted">{pct !== null ? T(`目标达成 ${pct}%（目标 ${formatMoney(target, "MYR", { compact: true })}）`, `${pct}% of target (${formatMoney(target, "MYR", { compact: true })})`) : T("未设定销售目标", "No sales target set")}</p>
              </Link>
            );
          })}
        </CardBody>
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border px-5 py-3 text-xs text-muted">
          <span>{T("品牌收入合计", "Division revenue")} <b className="text-foreground">{formatMoney(totals.rev)}</b></span>
          <span>{T("品牌支出合计", "Division expenses")} <b className="text-foreground">{formatMoney(totals.exp)}</b></span>
          {unassigned > 0 && <Link href="/hq/divisions" className="text-warning hover:underline">{T(`另有 ${formatMoney(unassigned)} 收入未归属品牌`, `${formatMoney(unassigned)} of revenue not mapped to a division`)}</Link>}
        </div>
      </Card>

      {/* AI workforce */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Stat label={T("AI 员工", "AI employees")} value={agents.length} href="/hq/agents" />
        <Stat label={T("已启用", "Active")} value={active} href="/hq/agents?state=active" />
        <Stat label={T("工作中", "Working")} value={working} />
        <Stat label={T("待命", "Standby")} value={standby} />
        <Stat label={T("今日完成", "Done today")} value={doneToday.count ?? 0} tone="positive" href="/hq/tasks?status=completed" />
        <Stat label={T("未完成任务", "Open tasks")} value={open.length} href="/hq/tasks" tone={overdue ? "warning" : undefined} sub={overdue ? T(`${overdue} 项逾期`, `${overdue} overdue`) : undefined} />
        <Stat label={T("等待批准", "Waiting approval")} value={waitingApproval} href="/hq/approvals" tone={waitingApproval ? "warning" : undefined} />
        <Stat label={T("今日 AI 成本", "AI cost today")} value={aiConnected ? `US$ ${aiCostToday.toFixed(2)}` : "US$ 0.00"} sub={aiConnected ? undefined : T("AI 未接入", "AI not connected")} href="/hq/ai-usage" />
      </div>
      {(failedRes.count ?? 0) > 0 && <p className="-mt-3 text-xs text-danger"><Link href="/hq/tasks?status=failed">{T(`${failedRes.count} 项任务失败`, `${failedRes.count} failed tasks`)}</Link></p>}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Founder action required */}
        <Card>
          <CardHeader title={T("需要你处理", "Founder action required")} />
          <CardBody className="divide-y divide-border p-0">
            <ActionRow href="/hq/approvals" label={T("业务审批（AI 提交）", "Business approvals")} n={approvalsRes.count ?? 0} tone="warning" />
            <ActionRow href="/expenses?status=pending_approval" label={T("支出等待批准", "Expenses to approve")} n={expPending.count ?? 0} tone="warning" />
            <ActionRow href="/claims?status=pending_approval" label={T("报销等待批准", "Claims to approve")} n={claimsPending.count ?? 0} tone="warning" />
            {important.map((t) => (
              <Link key={t.id} href={`/hq/tasks/${t.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2/60">
                <Badge tone={priorityTone(t.priority)}>{lbl(loc, PRIORITY, t.priority)}</Badge>
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <AgentChip a={t.assignee_agent_id ? agentById.get(t.assignee_agent_id) : null} href={false} />
              </Link>
            ))}
            {important.length === 0 && (approvalsRes.count ?? 0) + (expPending.count ?? 0) + (claimsPending.count ?? 0) === 0 && (
              <p className="px-5 py-6 text-center text-sm text-muted">{T("目前没有需要你处理的事项。", "Nothing needs you right now.")}</p>
            )}
          </CardBody>
        </Card>

        {/* Live activity */}
        <Card>
          <CardHeader title={T("实时工作记录", "Live office activity")} description={T("来自真实任务记录", "From the real task log")} action={<Link href="/hq/tasks" className="text-xs text-gold hover:underline">{T("全部任务", "All tasks")}</Link>} />
          <CardBody className="space-y-2.5">
            {(eventsRes.data ?? []).length === 0 && <p className="py-4 text-center text-sm text-muted">{T("还没有工作记录。", "No activity yet.")}</p>}
            {(eventsRes.data ?? []).map((e) => {
              const a = e.actor_agent_id ? agentById.get(e.actor_agent_id) : null;
              const task = e.hq_tasks as { ref_no: string; title: string } | null;
              return (
                <Link key={e.id} href={`/hq/tasks/${e.task_id}`} className="flex items-start gap-3 text-xs hover:text-gold">
                  <span className="w-24 shrink-0 tabular text-muted">{formatDateTime(e.created_at).replace(/ \d{4},?/, "")}</span>
                  <span className="min-w-0 flex-1">
                    <b>{a?.name ?? T("Founder / 系统", "Founder / system")}</b>{" "}
                    {e.kind === "created" ? T("建立了任务", "created") : e.kind === "status" ? T(`把状态改为「${lbl(loc, TASK_STATUS, e.to_status)}」`, `set status to ${lbl(loc, TASK_STATUS, e.to_status)}`) : e.kind === "assigned" ? T("分派给", "assigned to") + " " + e.body : e.kind === "approval" ? e.body : T("留言", "commented")}
                    {" · "}<span className="text-muted">{task?.ref_no} {task?.title}</span>
                  </span>
                </Link>
              );
            })}
          </CardBody>
        </Card>
      </div>

      {/* NOVA briefing */}
      <Card>
        <CardHeader title={T("NOVA 每日简报", "NOVA daily briefing")}
          description={brief ? `${briefRes.data?.title} · ${formatDateTime(briefRes.data?.created_at)} · WhatsApp：${T("未接入", "Not connected")}` : T("每天 08:30 自动生成（服务器定时器）。", "Generated daily at 08:30 by the server scheduler.")}
          action={<Link href="/hq/automations" className="text-xs text-gold hover:underline">{T("自动化中心", "Automations")}</Link>} />
        <CardBody>
          {!brief ? <p className="text-sm text-muted">{T("还没有简报。可以到自动化中心手动运行「Founder 每日经营简报」。", "No briefing yet. Run “Founder daily briefing” manually from the Automation Centre.")}</p> : (
            <div className="grid gap-4 text-sm md:grid-cols-3">
              <div>
                <p className="text-xs text-muted">{T("昨日收入", "Yesterday")}</p><p className="text-lg font-semibold tabular">{formatMoney(brief.yesterday_revenue)}</p>
                <p className="mt-2 text-xs text-muted">{T("本月累计收入", "Month to date")}</p><p className="font-semibold tabular">{formatMoney(brief.mtd_revenue)}</p>
                <p className="mt-2 text-xs text-muted">{T("本月已批准支出", "Approved expenses MTD")}</p><p className="font-semibold tabular">{formatMoney(brief.mtd_expenses)}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted">{T("各品牌（昨日 / 本月）", "Divisions (yesterday / MTD)")}</p>
                {brief.divisions.map((d) => <p key={d.name} className="flex justify-between gap-2"><span>{d.name}</span><span className="tabular">{formatMoney(d.yesterday, "MYR", { compact: true })} / {formatMoney(d.mtd, "MYR", { compact: true })}</span></p>)}
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted">{T("需要处理", "Needs attention")}</p>
                <p>{T("支出待批", "Expenses")} {brief.action_required.expenses_pending} · {T("报销待批", "Claims")} {brief.action_required.claims_pending} · {T("业务审批", "Approvals")} {brief.action_required.hq_approvals}</p>
                <p>{T("逾期发票", "Overdue invoices")} {brief.action_required.overdue_invoices}（{formatMoney(brief.action_required.overdue_amount)}）</p>
                <p>{T("7 天内到期供应商发票", "Supplier bills due 7d")} {brief.action_required.supplier_due_7d}</p>
                <p className="pt-1 text-xs text-muted">{T(`AI 团队昨日完成 ${brief.team.completed_yesterday} 项，自动化成功运行 ${brief.team.automation_runs_yesterday} 次`, `Team completed ${brief.team.completed_yesterday} tasks yesterday; ${brief.team.automation_runs_yesterday} successful automation runs`)}</p>
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function ActionRow({ href, label, n, tone }: { href: string; label: string; n: number; tone: "warning" | "danger" }) {
  if (!n) return null;
  return (
    <Link href={href} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2/60">
      <span className={`min-w-8 rounded-full px-2 py-0.5 text-center text-xs font-semibold ${tone === "danger" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning"}`}>{n}</span>
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-4 text-muted" />
    </Link>
  );
}

