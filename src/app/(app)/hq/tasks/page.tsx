import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { pageRange, PAGE_SIZE } from "@/lib/data";
import { formatDate, myDateIso, pgSearch } from "@/lib/utils";
import { lbl, PRIORITY, priorityTone, SOURCE, TASK_STATUS, taskTone } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { FilterBar, Pagination } from "@/components/filter-bar";
import { AgentChip, HqNotInstalled, hqPage } from "../hq-ui";
import { NewTaskButton } from "./task-actions";

export const metadata = { title: "Task Centre" };

export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const sp = await searchParams;
  const supabase = await createClient();
  const { from, to, page } = pageRange(Number(sp.page));
  const [agentsRes, divsRes] = await Promise.all([
    supabase.from("ai_agents").select("id, name, avatar, avatar_color, job_title, is_npc").order("sort_order"),
    supabase.from("business_divisions").select("id, name").neq("status", "archived").order("sort_order"),
  ]);
  let q = supabase.from("hq_tasks").select("id, ref_no, title, status, priority, due_date, source, assignee_agent_id, division_id, auto_closed, occurrences, created_at", { count: "exact" });
  const status = sp.status ?? "open";
  if (status === "open") q = q.not("status", "in", "(completed,cancelled,failed)");
  else if (status !== "all") q = q.eq("status", status);
  if (sp.agent) q = q.eq("assignee_agent_id", sp.agent);
  if (sp.division) q = q.eq("division_id", sp.division);
  if (sp.source) q = q.eq("source", sp.source);
  if (sp.due === "overdue") q = q.lt("due_date", myDateIso()).not("status", "in", "(completed,cancelled,failed)");
  if (sp.q) { const x = pgSearch(sp.q); q = q.or(`title.ilike.%${x}%,ref_no.ilike.%${x}%,objective.ilike.%${x}%`); }
  const { data: rows, count } = await q.order("created_at", { ascending: false }).range(from, to);
  const agents = agentsRes.data ?? [];
  const agentById = new Map(agents.map((a) => [a.id, a]));
  const divName = new Map((divsRes.data ?? []).map((d) => [d.id, d.name]));
  const agentOpts = agents.filter((a) => !a.is_npc).map((a) => ({ value: a.id, label: `${a.name} · ${a.job_title}` }));
  const divOpts = (divsRes.data ?? []).map((d) => ({ value: d.id, label: d.name }));
  const today = myDateIso();

  return (
    <div>
      <PageHeader title={T("任务中心", "Task centre")} description={T("所有 AI 员工、NOVA 指令及自动化产生的任务。同一问题自动合并，不重复建立。", "Every task from AI employees, NOVA and automations. Repeated findings are merged, never duplicated.")}
        actions={<NewTaskButton loc={loc} agents={agentOpts} divisions={divOpts} />} />
      <FilterBar dates={false} filters={[
        { name: "status", label: T("状态", "Status"), options: [{ value: "all", label: T("全部（含已结束）", "All incl. closed") }, ...Object.keys(TASK_STATUS).map((k) => ({ value: k, label: lbl(loc, TASK_STATUS, k) }))] },
        { name: "agent", label: T("员工", "Employee"), options: agentOpts },
        { name: "division", label: T("品牌", "Division"), options: divOpts },
        { name: "source", label: T("来源", "Source"), options: Object.keys(SOURCE).map((k) => ({ value: k, label: lbl(loc, SOURCE, k) })) },
        { name: "due", label: T("期限", "Deadline"), options: [{ value: "overdue", label: T("已逾期", "Overdue") }] },
      ]} />
      <Card>
        <Table>
          <thead><tr><Th>{T("任务", "Task")}</Th><Th>{T("负责", "Owner")}</Th><Th className="hidden md:table-cell">{T("品牌", "Division")}</Th><Th>{T("优先级", "Priority")}</Th><Th>{T("状态", "Status")}</Th><Th className="hidden lg:table-cell">{T("期限", "Deadline")}</Th><Th className="hidden lg:table-cell">{T("来源", "Source")}</Th></tr></thead>
          <tbody>
            {(rows ?? []).length === 0 && <EmptyRow colSpan={7}>{T("没有符合条件的任务", "No tasks")}</EmptyRow>}
            {(rows ?? []).map((t) => (
              <tr key={t.id} className="hover:bg-surface-2/50">
                <Td><Link href={`/hq/tasks/${t.id}`} className="font-medium hover:text-gold">{t.title}</Link><span className="block font-mono text-[10px] text-muted">{t.ref_no}{t.occurrences > 1 ? ` · ${T(`已合并 ${t.occurrences} 次发现`, `merged ${t.occurrences}×`)}` : ""}</span></Td>
                <Td><AgentChip a={t.assignee_agent_id ? agentById.get(t.assignee_agent_id) : null} href={false} /></Td>
                <Td className="hidden md:table-cell text-muted">{t.division_id ? divName.get(t.division_id) : T("集团", "Group")}</Td>
                <Td><Badge tone={priorityTone(t.priority)}>{lbl(loc, PRIORITY, t.priority)}</Badge></Td>
                <Td><Badge tone={taskTone(t.status)}>{lbl(loc, TASK_STATUS, t.status)}</Badge>{t.auto_closed && <span className="block text-[10px] text-muted">{T("条件解除自动关闭", "auto-resolved")}</span>}</Td>
                <Td className={`hidden lg:table-cell ${t.due_date && t.due_date < today && !["completed", "cancelled", "failed"].includes(t.status) ? "text-danger" : "text-muted"}`}>{t.due_date ? formatDate(t.due_date) : "—"}</Td>
                <Td className="hidden lg:table-cell text-muted">{lbl(loc, SOURCE, t.source)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} />
    </div>
  );
}
