import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ACTIVATION, AGENT_STATE, agentState, agentStateTone, lbl, LEVEL } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, HqNotInstalled, hqPage, SubNav } from "../hq-ui";

export const metadata = { title: "AI Employees" };

export default async function AgentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const sp = await searchParams;
  const supabase = await createClient();
  const [depts, agentsRes, openRes, autos] = await Promise.all([
    supabase.from("hq_departments").select("id, code, name, name_zh, description_zh").order("sort_order"),
    supabase.from("ai_agents").select("id, employee_code, name, avatar, avatar_color, job_title, job_title_zh, department_id, activation, is_npc, permission_level, work_shift").order("sort_order"),
    supabase.from("hq_tasks").select("assignee_agent_id, status").not("status", "in", "(completed,cancelled,failed)").not("assignee_agent_id", "is", null).limit(2000),
    supabase.from("hq_automations").select("agent_id, consecutive_failures").eq("status", "enabled").gt("consecutive_failures", 0),
  ]);
  const counts = new Map<string, Record<string, number>>();
  for (const t of openRes.data ?? []) {
    const c = counts.get(t.assignee_agent_id!) ?? {};
    c[t.status] = (c[t.status] ?? 0) + 1; c.open = (c.open ?? 0) + 1;
    counts.set(t.assignee_agent_id!, c);
  }
  for (const a of autos.data ?? []) if (a.agent_id) { const c = counts.get(a.agent_id) ?? {}; c.failing = 1; counts.set(a.agent_id, c); }
  let agents = agentsRes.data ?? [];
  if (sp.state === "active") agents = agents.filter((a) => a.activation === "active" && !a.is_npc);
  if (sp.state === "registered") agents = agents.filter((a) => a.activation !== "active" || a.is_npc);
  const activeN = (agentsRes.data ?? []).filter((a) => a.activation === "active" && !a.is_npc).length;

  return (
    <div className="space-y-6">
      <PageHeader title={T("AI 员工", "AI employees")}
        description={T(`${agentsRes.data?.length ?? 0} 个职位共用一个 AI 运行系统（不是 ${agentsRes.data?.length ?? 0} 个一直运行的付费模型）。${activeN} 位已启用规则工具；其余已注册，待工具或接入完成后启用。状态来自真实任务记录。`,
          `${agentsRes.data?.length ?? 0} roles share one runtime (not ${agentsRes.data?.length ?? 0} always-on paid models). ${activeN} have working rule tools; the rest are registered until their tools are connected. Status comes from real task records.`)} />
      <SubNav active={sp.state ? `/hq/agents?state=${sp.state}` : "/hq/agents"} items={[
        { href: "/hq/agents", label: T("全部", "All") }, { href: "/hq/agents?state=active", label: T("已启用", "Active") }, { href: "/hq/agents?state=registered", label: T("已注册 / NPC", "Registered / NPC") },
      ]} />
      {(depts.data ?? []).map((d) => {
        const list = agents.filter((a) => a.department_id === d.id);
        if (!list.length) return null;
        return (
          <Card key={d.id}>
            <CardHeader title={loc === "zh" ? `${d.name_zh} · ${d.name}` : d.name} description={d.description_zh} />
            <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-3">
              {list.map((a) => {
                const c = counts.get(a.id);
                const st = agentState(a, c);
                return (
                  <Link key={a.id} href={`/hq/agents/${a.id}`} className="flex items-start gap-3 bg-surface p-4 hover:bg-surface-2/60">
                    <Avatar avatar={a.avatar} color={a.avatar_color} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2"><span className="font-semibold">{a.name}</span><span className="font-mono text-[10px] text-muted">{a.employee_code}</span></p>
                      <p className="truncate text-xs text-muted">{loc === "zh" ? a.job_title_zh ?? a.job_title : a.job_title}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <Badge tone={agentStateTone(st)}>{lbl(loc, AGENT_STATE, st)}</Badge>
                        {a.activation !== "active" && !a.is_npc && <Badge>{lbl(loc, ACTIVATION, a.activation)}</Badge>}
                        {!a.is_npc && <Badge tone="neutral">{lbl(loc, LEVEL, a.permission_level)}</Badge>}
                        {c?.open ? <Badge tone="gold">{T(`${c.open} 项任务`, `${c.open} tasks`)}</Badge> : null}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
