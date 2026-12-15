import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolvePeriod } from "@/lib/periods";
import { formatMoney, num } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { AUTOMATION_STATUS, DIVISION_STATUS, lbl, TASK_STATUS, taskTone } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { PeriodFilter } from "@/components/period-filter";
import { AgentChip, HqNotInstalled, hqPage } from "../../hq-ui";
import { DivisionForm, DivisionStatusButtons } from "../division-actions";

export default async function DivisionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const { id } = await params;
  const sp = await searchParams;
  const p = resolvePeriod(sp.period, sp.from, sp.to);
  const supabase = await createClient();
  const { data: d } = await supabase.from("business_divisions").select("*").eq("id", id).maybeSingle();
  if (!d) notFound();
  const [perf, units, income, tasks, autos, agents, managers] = await Promise.all([
    supabase.rpc("division_performance", { p_from: p.from, p_to: p.to }),
    supabase.from("business_units").select("id, name, name_zh").eq("division_id", id),
    supabase.from("income_records").select("id, ref_no, income_date, customer_name, description, amount_myr, business_units!inner(division_id, name)").eq("business_units.division_id", id).eq("is_void", false).gte("income_date", p.from).lte("income_date", p.to).order("income_date", { ascending: false }).limit(10),
    supabase.from("hq_tasks").select("id, ref_no, title, status, assignee_agent_id, due_date").eq("division_id", id).not("status", "in", "(completed,cancelled,failed)").order("created_at", { ascending: false }).limit(10),
    supabase.from("hq_automations").select("id, name_zh, status, requires, handler, last_run_at").eq("division_id", id).order("sort_order"),
    supabase.from("ai_agents").select("id, name, avatar, avatar_color, job_title, job_title_zh, division_ids").contains("division_ids", [id]).eq("is_npc", false).order("sort_order"),
    supabase.from("ai_agents").select("id, name, job_title").eq("is_npc", false).order("sort_order"),
  ]);
  const r = (perf.data ?? []).find((x) => x.division_id === id);
  const agentById = new Map((agents.data ?? []).map((a) => [a.id, a]));
  const manager = (agents.data ?? []).find((a) => a.id === d.manager_agent_id);
  const target = num(d.monthly_target_myr);

  return (
    <div className="space-y-6">
      <PageHeader
        title={<span className="flex items-center gap-3"><span className="size-3 rounded-full" style={{ background: d.color }} />{d.name}<Badge tone={d.status === "active" ? "success" : "warning"}>{lbl(loc, DIVISION_STATUS, d.status)}</Badge></span>}
        description={d.tagline_zh ?? d.tagline ?? undefined}
        actions={<>
          <DivisionForm loc={loc} d={{ ...d, monthly_target_myr: num(d.monthly_target_myr), monthly_ai_budget_usd: num(d.monthly_ai_budget_usd) }} managers={(managers.data ?? []).map((a) => ({ value: a.id, label: `${a.name} · ${a.job_title}` }))} label={T("编辑", "Edit")} />
          <DivisionStatusButtons loc={loc} id={d.id} status={d.status} />
        </>} />
      <PeriodFilter value={p.key} from={p.from} to={p.to} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={T("收入", "Revenue")} value={formatMoney(r?.revenue ?? 0)} href="/revenue" />
        <Stat label={T("支出", "Expenses")} value={formatMoney(r?.expenses ?? 0)} href="/expenses" />
        <Stat label={T("利润", "Profit")} value={formatMoney(r?.profit ?? 0)} tone={num(r?.profit) < 0 ? "negative" : "positive"} />
        <Stat label={T("客户", "Customers")} value={r?.customers ?? 0} />
        <Stat label={T("交易笔数", "Transactions")} value={r?.revenue_count ?? 0} />
        <Stat label={T("月度目标", "Monthly target")} value={target > 0 ? formatMoney(target) : T("未设定", "Not set")} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={T("最近收入", "Recent revenue")} description={T("按收入类别归属本品牌的已入账收入", "Recorded income in this division's revenue categories")} />
          <Table>
            <thead><tr><Th>{T("日期", "Date")}</Th><Th>{T("说明", "Description")}</Th><Th align="right">{T("金额", "Amount")}</Th></tr></thead>
            <tbody>
              {(income.data ?? []).length === 0 && <EmptyRow colSpan={3}>{T("这个期间没有收入记录。", "No revenue in this period.")}</EmptyRow>}
              {(income.data ?? []).map((i) => (
                <tr key={i.id}><Td className="whitespace-nowrap text-muted">{formatDate(i.income_date)}</Td><Td>{i.description}<span className="block text-xs text-muted">{i.ref_no} · {i.customer_name ?? "—"}</span></Td><Td align="right">{formatMoney(i.amount_myr)}</Td></tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title={T("品牌资料", "Profile")} />
          <CardBody className="space-y-4 text-sm">
            <div><p className="text-xs text-muted">{T("AI 品牌经理", "AI business manager")}</p><div className="mt-1"><AgentChip a={manager} /></div></div>
            <div><p className="text-xs text-muted">{T("收入来源", "Revenue streams")}</p><div className="mt-1 flex flex-wrap gap-1">{(d.revenue_streams ?? []).map((s: string) => <Badge key={s}>{s}</Badge>)}</div></div>
            <div><p className="text-xs text-muted">{T("收入类别（计入本品牌）", "Revenue categories counted here")}</p>
              {(units.data ?? []).length ? <p className="mt-1">{(units.data ?? []).map((u) => (loc === "zh" && u.name_zh) || u.name).join("、")}</p>
                : <p className="mt-1 text-warning">{T("尚未设定 — 到品牌板块页面选择。", "None yet — map them on the divisions page.")}</p>}</div>
            {d.guardrails_zh && <div><p className="text-xs text-muted">{T("AI 守则", "AI guardrails")}</p><p className="mt-1 rounded-lg bg-warning-soft/50 p-2 text-xs">{d.guardrails_zh}</p></div>}
            <div><p className="text-xs text-muted">{T("负责的 AI 员工", "AI staff covering this division")}</p><div className="mt-1 flex flex-wrap gap-2">{(agents.data ?? []).map((a) => <AgentChip key={a.id} a={a} />)}</div></div>
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={T("进行中的任务", "Open tasks")} action={<Link href={`/hq/tasks?division=${id}`} className="text-xs text-gold hover:underline">{T("全部", "All")}</Link>} />
          <CardBody className="divide-y divide-border p-0">
            {(tasks.data ?? []).length === 0 && <p className="px-5 py-6 text-center text-sm text-muted">{T("没有进行中的任务", "No open tasks")}</p>}
            {(tasks.data ?? []).map((t) => (
              <Link key={t.id} href={`/hq/tasks/${t.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2/60">
                <Badge tone={taskTone(t.status)}>{lbl(loc, TASK_STATUS, t.status)}</Badge><span className="min-w-0 flex-1 truncate">{t.title}</span>
                <AgentChip a={t.assignee_agent_id ? agentById.get(t.assignee_agent_id) : null} href={false} />
              </Link>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={T("自动化", "Automation workflows")} action={<Link href={`/hq/automations?category=${d.code}`} className="text-xs text-gold hover:underline">{T("自动化中心", "Automation centre")}</Link>} />
          <CardBody className="divide-y divide-border p-0">
            {(autos.data ?? []).map((a) => (
              <Link key={a.id} href={`/hq/automations/${a.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-surface-2/60">
                <span className="min-w-0 flex-1 truncate">{a.name_zh}</span>
                {a.status === "enabled" ? <Badge tone="success">{lbl(loc, AUTOMATION_STATUS, a.status)}</Badge> : <Badge>{a.requires?.length ? T("未启用 · 缺少接入", "Not enabled · needs integration") : lbl(loc, AUTOMATION_STATUS, a.status)}</Badge>}
              </Link>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
