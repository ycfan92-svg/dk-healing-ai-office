import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils";
import { num } from "@/lib/money";
import { ACTIVATION, AGENT_STATE, agentState, agentStateTone, lbl, LEVEL, SHIFT, TASK_STATUS, taskTone } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { AgentChip, Avatar, HqNotInstalled, hqPage } from "../../hq-ui";
import { NovaBox } from "../../nova-box";
import { ActivationButtons, AgentEditForm, AssignTaskButton, MemoryForm, ToolsEditor } from "../agent-actions";

export default async function AgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { s, loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const { id } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase.from("ai_agents").select("*").eq("id", id).maybeSingle();
  if (!a) notFound();
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const [dept, boss, team, depts, allAgents, divisions, tools, tasks, events, memory, usage, autos] = await Promise.all([
    supabase.from("hq_departments").select("name, name_zh").eq("id", a.department_id).single(),
    a.reports_to ? supabase.from("ai_agents").select("id, name, avatar, avatar_color").eq("id", a.reports_to).single() : Promise.resolve({ data: null }),
    supabase.from("ai_agents").select("id, name, avatar, avatar_color").eq("reports_to", id).order("sort_order"),
    supabase.from("hq_departments").select("id, name, name_zh").order("sort_order"),
    supabase.from("ai_agents").select("id, name, job_title").order("sort_order"),
    supabase.from("business_divisions").select("id, name").neq("status", "archived").order("sort_order"),
    supabase.from("hq_tools").select("key, name, name_zh, level, status").order("level"),
    supabase.from("hq_tasks").select("id, ref_no, title, status, priority, due_date, completed_at, auto_closed, reopen_count, created_at, started_at").eq("assignee_agent_id", id).order("created_at", { ascending: false }).limit(300),
    supabase.from("hq_task_events").select("id, kind, body, to_status, created_at, task_id, hq_tasks(ref_no, title)").eq("actor_agent_id", id).order("created_at", { ascending: false }).limit(15),
    supabase.from("ai_agent_memory").select("id, kind, content, source, created_at, expires_at").eq("agent_id", id).order("created_at", { ascending: false }).limit(20),
    supabase.from("hq_ai_usage_logs").select("cost_usd, input_tokens, output_tokens").eq("agent_id", id).gte("created_at", monthStart),
    supabase.from("hq_automations").select("id, name_zh, status, consecutive_failures").eq("agent_id", id).order("sort_order"),
  ]);
  const all = tasks.data ?? [];
  const open = all.filter((t) => !["completed", "cancelled", "failed"].includes(t.status));
  const counts: Record<string, number> = {};
  for (const t of open) counts[t.status] = (counts[t.status] ?? 0) + 1;
  if ((autos.data ?? []).some((x) => x.status === "enabled" && x.consecutive_failures > 0)) counts.failing = 1;
  const st = agentState(a, counts);
  // Real KPIs from the task log (auto-closed tasks are excluded so nothing is inflated)
  const real = all.filter((t) => !t.auto_closed && t.status !== "cancelled");
  const done = real.filter((t) => t.status === "completed");
  const withDue = done.filter((t) => t.due_date);
  const onTime = withDue.filter((t) => t.completed_at && t.completed_at.slice(0, 10) <= t.due_date!);
  const failed = real.filter((t) => t.status === "failed").length;
  const reopened = real.filter((t) => t.reopen_count > 0).length;
  const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");
  const cost = (usage.data ?? []).reduce((x, r) => x + num(r.cost_usd), 0);
  const tokens = (usage.data ?? []).reduce((x, r) => x + r.input_tokens + r.output_tokens, 0);
  const isOwner = can(s.role, "hq.manage");
  const divName = new Map((divisions.data ?? []).map((d) => [d.id, d.name]));

  return (
    <div className="space-y-6">
      <PageHeader
        title={<span className="flex items-center gap-3"><Avatar avatar={a.avatar} color={a.avatar_color} size="lg" /><span><span className="block">{a.name} <span className="font-mono text-sm text-muted">{a.employee_code}</span></span><span className="block text-sm font-normal text-muted">{loc === "zh" ? `${a.job_title_zh ?? ""} · ${a.job_title}` : a.job_title}</span></span></span>}
        actions={<>
          {!a.is_npc && <AssignTaskButton loc={loc} agentId={a.id} divisions={(divisions.data ?? []).map((d) => ({ value: d.id, label: d.name }))} />}
          {isOwner && <AgentEditForm loc={loc} a={{ ...a, monthly_ai_budget_usd: num(a.monthly_ai_budget_usd) }}
            departments={(depts.data ?? []).map((d) => ({ value: d.id, label: loc === "zh" ? d.name_zh ?? d.name : d.name }))}
            managers={(allAgents.data ?? []).map((m) => ({ value: m.id, label: `${m.name} · ${m.job_title}` }))}
            shifts={Object.keys(SHIFT).map((k) => ({ value: k, label: lbl(loc, SHIFT, k) }))} />}
          {isOwner && !a.is_npc && <ActivationButtons loc={loc} id={a.id} activation={a.activation} />}
        </>} />

      <div className="flex flex-wrap gap-2">
        <Badge tone={agentStateTone(st)}>{T("当前状态", "Status")}：{lbl(loc, AGENT_STATE, st)}</Badge>
        <Badge>{lbl(loc, ACTIVATION, a.activation)}</Badge>
        {!a.is_npc && <Badge tone="neutral">{lbl(loc, LEVEL, a.permission_level)}</Badge>}
        <Badge tone="neutral">{lbl(loc, SHIFT, a.work_shift)}</Badge>
        {a.is_npc && <Badge tone="gold">{T("NPC：只使用本地动画，不调用付费 AI", "NPC: local animation only, never a paid model")}</Badge>}
      </div>

      {!a.is_npc && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label={T("待处理任务", "Pending tasks")} value={open.length} />
          <Stat label={T("已完成任务", "Completed")} value={done.length} />
          <Stat label={T("完成率", "Completion rate")} value={pct(done.length, real.length)} />
          <Stat label={T("准时率", "Deadline compliance")} value={pct(onTime.length, withDue.length)} />
          <Stat label={T("失败 / 重开", "Failed / reopened")} value={`${failed} / ${reopened}`} />
          <Stat label={T("本月 AI 成本", "AI cost this month")} value={`US$ ${cost.toFixed(2)}`} sub={tokens ? `${tokens.toLocaleString()} tokens` : T("AI 未接入", "AI not connected")} />
        </div>
      )}

      {!a.is_npc && <NovaBox loc={loc} agentName={a.name} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={T("任务", "Tasks")} action={<Link href={`/hq/tasks?agent=${a.id}`} className="text-xs text-gold hover:underline">{T("全部", "All")}</Link>} />
          <CardBody className="divide-y divide-border p-0">
            {all.length === 0 && <p className="px-5 py-6 text-center text-sm text-muted">{T("还没有任务。没有任务时员工保持待命，不会产生 AI 请求。", "No tasks yet. With no work the employee stays on standby and makes no AI requests.")}</p>}
            {[...open, ...all.filter((t) => !open.includes(t))].slice(0, 12).map((t) => (
              <Link key={t.id} href={`/hq/tasks/${t.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-surface-2/60">
                <Badge tone={taskTone(t.status)}>{lbl(loc, TASK_STATUS, t.status)}</Badge>
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                {t.auto_closed && <span className="text-[10px] text-muted">{T("条件解除", "auto-resolved")}</span>}
                <span className="font-mono text-[10px] text-muted">{t.ref_no}</span>
              </Link>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={T("员工资料", "Profile")} />
          <CardBody className="space-y-3 text-sm">
            <Row k={T("部门", "Department")} v={loc === "zh" ? dept.data?.name_zh ?? dept.data?.name : dept.data?.name} />
            <div><p className="text-xs text-muted">{T("直属上司", "Reports to")}</p><div className="mt-1">{boss.data ? <AgentChip a={boss.data} /> : <span>Founder / CEO</span>}</div></div>
            {(team.data ?? []).length > 0 && <div><p className="text-xs text-muted">{T("下属", "Team")}</p><div className="mt-1 flex flex-wrap gap-2">{team.data!.map((m) => <AgentChip key={m.id} a={m} />)}</div></div>}
            <Row k={T("负责品牌", "Divisions")} v={(a.division_ids ?? []).map((d: string) => divName.get(d)).filter(Boolean).join("、") || "—"} />
            <Row k={T("工作职责", "Job description")} v={a.job_description} />
            <Row k={T("性格", "Personality")} v={a.personality} />
            <Row k={T("技能", "Skills")} v={(a.skills ?? []).join("、")} />
            <Row k={T("绩效指标", "KPIs")} v={(a.kpis ?? []).join("、")} />
            <Row k={T("升级规则", "Escalation rules")} v={a.escalation_rules} />
          </CardBody>
        </Card>
      </div>

      {!a.is_npc && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title={T("可用工具（服务器端权限检查）", "Tools (enforced server-side)")} description={T("员工只能使用已勾选、已接入且不超过权限等级的工具。", "An employee can only use ticked, connected tools within their permission level.")} />
            <CardBody><ToolsEditor loc={loc} agentId={a.id} all={tools.data ?? []} selected={a.tools ?? []} canEdit={isOwner} /></CardBody>
          </Card>
          <Card>
            <CardHeader title={T("工作记忆", "Working memory")} action={<MemoryForm loc={loc} agentId={a.id} />} />
            <CardBody className="space-y-2">
              {(memory.data ?? []).length === 0 && <p className="text-sm text-muted">{T("还没有记忆。", "No memory yet.")}</p>}
              {(memory.data ?? []).map((m) => (
                <div key={m.id} className="rounded-lg bg-surface-2/60 p-2.5 text-xs">
                  <p className="mb-1 text-muted">{m.kind === "long_term" ? T("长期", "Long-term") : T("短期", "Short-term")} · {m.source} · {formatDateTime(m.created_at)}</p>
                  <p className="whitespace-pre-line">{m.content}</p>
                </div>
              ))}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={T("负责的自动化", "Automations")} />
            <CardBody className="divide-y divide-border p-0">
              {(autos.data ?? []).length === 0 && <p className="px-5 py-4 text-sm text-muted">—</p>}
              {(autos.data ?? []).map((x) => (
                <Link key={x.id} href={`/hq/automations/${x.id}`} className="flex items-center gap-2 px-5 py-2.5 text-sm hover:bg-surface-2/60">
                  <span className="flex-1 truncate">{x.name_zh}</span>
                  <Badge tone={x.status === "enabled" ? (x.consecutive_failures ? "danger" : "success") : "neutral"}>{x.status === "enabled" ? (x.consecutive_failures ? T("失败", "Failing") : T("已启用", "Enabled")) : T("未启用", "Not enabled")}</Badge>
                </Link>
              ))}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={T("工作记录", "Work history")} />
            <CardBody className="space-y-2">
              {(events.data ?? []).length === 0 && <p className="text-sm text-muted">{T("还没有记录。", "No history yet.")}</p>}
              {(events.data ?? []).map((e) => {
                const t = e.hq_tasks as { ref_no: string; title: string } | null;
                return <Link key={e.id} href={`/hq/tasks/${e.task_id}`} className="block text-xs hover:text-gold"><span className="text-muted">{formatDateTime(e.created_at)}</span> · {e.kind === "status" ? lbl(loc, TASK_STATUS, e.to_status) : e.kind} · {t?.ref_no} {t?.title}</Link>;
              })}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string | null | undefined }) {
  return <div><p className="text-xs text-muted">{k}</p><p className="mt-0.5 whitespace-pre-line">{v || "—"}</p></div>;
}
