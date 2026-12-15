import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { formatMoney } from "@/lib/money";
import { APPROVAL_CATEGORY, CLOSED_STATUSES, lbl, PRIORITY, priorityTone, SOURCE, TASK_STATUS, TASK_STATUS_FLOW, taskTone } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { AgentChip, HqNotInstalled, hqPage } from "../../hq-ui";
import { AssignSelect, CommentBox, NewTaskButton, RequestApprovalButton, TaskStatusControl } from "../task-actions";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const { id } = await params;
  const supabase = await createClient();
  const { data: t } = await supabase.from("hq_tasks").select("*").eq("id", id).maybeSingle();
  if (!t) notFound();
  const [agentsRes, divsRes, events, subtasks, parent, approvals, automation, profiles] = await Promise.all([
    supabase.from("ai_agents").select("id, name, avatar, avatar_color, job_title, is_npc").order("sort_order"),
    supabase.from("business_divisions").select("id, name").order("sort_order"),
    supabase.from("hq_task_events").select("*").eq("task_id", id).order("created_at"),
    supabase.from("hq_tasks").select("id, ref_no, title, status").eq("parent_task_id", id).order("created_at"),
    t.parent_task_id ? supabase.from("hq_tasks").select("id, ref_no, title").eq("id", t.parent_task_id).single() : Promise.resolve({ data: null }),
    supabase.from("hq_approval_requests").select("id, ref_no, title, category, status, amount_myr, decision_note, decided_at, created_at").eq("task_id", id).order("created_at"),
    t.automation_id ? supabase.from("hq_automations").select("id, name_zh").eq("id", t.automation_id).single() : Promise.resolve({ data: null }),
    supabase.from("profiles").select("id, full_name, email"),
  ]);
  const agents = agentsRes.data ?? [];
  const agentById = new Map(agents.map((a) => [a.id, a]));
  const who = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name || p.email]));
  const division = (divsRes.data ?? []).find((d) => d.id === t.division_id);
  const closed = (CLOSED_STATUSES as readonly string[]).includes(t.status);
  const agentOpts = agents.filter((a) => !a.is_npc).map((a) => ({ value: a.id, label: `${a.name} · ${a.job_title}` }));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{t.title}<Badge tone={taskTone(t.status)}>{lbl(loc, TASK_STATUS, t.status)}</Badge></span>}
        description={<span className="font-mono text-xs">{t.ref_no} · {lbl(loc, SOURCE, t.source)}{automation.data ? ` · ${automation.data.name_zh}` : ""} · {formatDateTime(t.created_at)}</span>}
        actions={!closed ? <><NewTaskButton loc={loc} agents={agentOpts} divisions={(divsRes.data ?? []).map((d) => ({ value: d.id, label: d.name }))} parentId={t.id} /><RequestApprovalButton loc={loc} taskId={t.id} /></> : undefined} />

      {t.auto_closed && <p className="rounded-lg bg-success-soft px-4 py-2 text-sm text-success">{t.result}</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title={T("目标", "Objective")} />
            <CardBody className="space-y-4 text-sm">
              <p className="whitespace-pre-line">{t.objective || "—"}</p>
              {t.link && <Link href={t.link} className="inline-block text-xs text-gold hover:underline">{T("打开相关记录 →", "Open the related record →")}</Link>}
              {t.deliverables && <div><p className="text-xs text-muted">{T("交付成果", "Deliverables")}</p><p className="whitespace-pre-line">{t.deliverables}</p></div>}
              {t.result && !t.auto_closed && <div><p className="text-xs text-muted">{T("完成结果 / 证据", "Result / evidence")}</p><p className="whitespace-pre-line">{t.result}</p></div>}
            </CardBody>
          </Card>

          {(approvals.data ?? []).length > 0 && (
            <Card>
              <CardHeader title={T("审批", "Approvals")} />
              <CardBody className="space-y-2 text-sm">
                {approvals.data!.map((a) => (
                  <Link key={a.id} href="/hq/approvals" className="flex flex-wrap items-center gap-2 hover:text-gold">
                    <Badge tone={statusTone(a.status === "pending" ? "pending_approval" : a.status)}>{a.status}</Badge>
                    <span className="font-mono text-xs text-muted">{a.ref_no}</span><span>{a.title}</span>
                    <span className="text-xs text-muted">{lbl(loc, APPROVAL_CATEGORY, a.category)}{a.amount_myr ? ` · ${formatMoney(a.amount_myr)}` : ""}{a.decision_note ? ` · ${a.decision_note}` : ""}</span>
                  </Link>
                ))}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title={T("工作记录", "Activity")} />
            <CardBody className="space-y-3">
              {(events.data ?? []).map((e) => {
                const a = e.actor_agent_id ? agentById.get(e.actor_agent_id) : null;
                const actor = a?.name ?? (e.actor_user_id ? who.get(e.actor_user_id) : T("系统", "System"));
                return (
                  <div key={e.id} className="flex gap-3 text-sm">
                    <span className="w-28 shrink-0 text-xs text-muted">{formatDateTime(e.created_at)}</span>
                    <div className="min-w-0 flex-1">
                      <b>{actor}</b>{" "}
                      <span className="text-muted">
                        {e.kind === "created" ? T("建立任务", "created the task") : e.kind === "status" ? `${lbl(loc, TASK_STATUS, e.from_status)} → ${lbl(loc, TASK_STATUS, e.to_status)}` : e.kind === "assigned" ? T("分派给 ", "assigned to ") + e.body : e.kind === "approval" ? "" : ""}
                      </span>
                      {e.kind !== "created" && e.kind !== "assigned" && e.body && <p className="mt-0.5 whitespace-pre-line">{e.body}</p>}
                    </div>
                  </div>
                );
              })}
              <div className="border-t border-border pt-3"><CommentBox loc={loc} id={t.id} /></div>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardBody className="space-y-4 text-sm">
              <div><p className="mb-1 text-xs text-muted">{T("负责员工", "Responsible employee")}</p>{closed ? <AgentChip a={t.assignee_agent_id ? agentById.get(t.assignee_agent_id) : null} /> : <AssignSelect loc={loc} id={t.id} value={t.assignee_agent_id} agents={agentOpts} />}</div>
              <div><p className="mb-1 text-xs text-muted">{closed ? T("重新打开 / 更改状态", "Reopen / change status") : T("状态", "Status")}</p><TaskStatusControl loc={loc} id={t.id} status={t.status} options={[...TASK_STATUS_FLOW]} /></div>
              <Info k={T("优先级", "Priority")} v={<Badge tone={priorityTone(t.priority)}>{lbl(loc, PRIORITY, t.priority)}</Badge>} />
              <Info k={T("品牌", "Division")} v={division?.name ?? T("集团", "Group")} />
              <Info k={T("期限", "Deadline")} v={t.due_date ? formatDate(t.due_date) : "—"} />
              <Info k={T("需要 Founder 批准", "Needs Founder approval")} v={t.requires_approval ? T("是", "Yes") : T("否", "No")} />
              {parent.data && <Info k={T("上级任务", "Parent task")} v={<Link href={`/hq/tasks/${parent.data.id}`} className="hover:text-gold">{parent.data.ref_no} {parent.data.title}</Link>} />}
              {t.occurrences > 1 && <Info k={T("合并发现", "Merged findings")} v={T(`同一问题被发现 ${t.occurrences} 次，已合并为一项任务`, `Found ${t.occurrences} times, merged into one task`)} />}
              <Info k={T("AI 成本（预计 / 实际）", "AI cost (est. / actual)")} v={`US$ ${Number(t.estimated_cost_usd).toFixed(2)} / ${Number(t.actual_cost_usd).toFixed(2)}`} />
              {t.started_at && <Info k={T("开始", "Started")} v={formatDateTime(t.started_at)} />}
              {t.completed_at && <Info k={T("结束", "Closed")} v={formatDateTime(t.completed_at)} />}
            </CardBody>
          </Card>
          {(subtasks.data ?? []).length > 0 && (
            <Card>
              <CardHeader title={T("子任务", "Subtasks")} />
              <CardBody className="space-y-2 text-sm">
                {subtasks.data!.map((s) => <Link key={s.id} href={`/hq/tasks/${s.id}`} className="flex items-center gap-2 hover:text-gold"><Badge tone={taskTone(s.status)}>{lbl(loc, TASK_STATUS, s.status)}</Badge><span className="truncate">{s.title}</span></Link>)}
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Info({ k, v }: { k: string; v: React.ReactNode }) {
  return <div><p className="text-xs text-muted">{k}</p><div className="mt-0.5">{v}</div></div>;
}
