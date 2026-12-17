import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { lbl, MEETING_KIND, MEETING_PURPOSE, MEETING_STATUS, meetingTone, PRIORITY, priorityTone, TASK_STATUS, taskTone } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AgentChip, Avatar, HqNotInstalled, hqPage } from "../../hq-ui";

type Decision = { text: string; owner?: string; task_id?: string; due?: string };
type Risk = { text: string; priority: string };

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const { id } = await params;
  const supabase = await createClient();
  const { data: m } = await supabase.from("hq_meetings").select("*").eq("id", id).maybeSingle();
  if (!m) notFound();
  const [agents, msgs, tasks] = await Promise.all([
    supabase.from("ai_agents").select("id, name, avatar, avatar_color, job_title_zh, job_title"),
    supabase.from("hq_meeting_messages").select("*").eq("meeting_id", id).order("created_at"),
    supabase.from("hq_tasks").select("id, ref_no, title, status, priority, due_date, assignee_agent_id").eq("meeting_id", id).order("created_at"),
  ]);
  const agentById = new Map((agents.data ?? []).map((a) => [a.id, a]));
  const decisions = (m.decisions as Decision[]) ?? [];
  const risks = (m.risks as Risk[]) ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title={<span className="flex flex-wrap items-center gap-2">{m.title}<Badge tone={meetingTone(m.status)}>{lbl(loc, MEETING_STATUS, m.status)}</Badge></span>}
        description={`${m.ref_no ?? ""} · ${lbl(loc, MEETING_KIND, m.kind)} · ${formatDateTime(m.started_at ?? m.created_at)} · ${T("规则模式（AI 费用 RM 0）", "Rule mode (AI cost RM 0)")}`} />
      <Card>
        <CardBody className="space-y-3 text-sm">
          <p><span className="text-muted">{T("会议目的：", "Objective: ")}</span>{m.objective}</p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-muted">{T("参加：", "Attending: ")}</span>
            {(m.participant_ids ?? []).map((p: string) => <AgentChip key={p} a={agentById.get(p)} />)}
          </div>
          {m.cancel_reason && <p className="rounded-lg bg-surface-2 px-3 py-2 text-muted">{m.cancel_reason}</p>}
          {m.approval_required && <p className="rounded-lg bg-warning-soft px-3 py-2 text-warning">{T("有紧急事项，需要 Founder 关注。", "Urgent items need the Founder's attention.")}</p>}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title={T("会议记录（逐条）", "Transcript")} description={T("每一句都来自系统真实记录。", "Every line comes from real records.")} />
          <CardBody className="space-y-3">
            {(msgs.data ?? []).length === 0 && <p className="text-sm text-muted">{T("没有发言（会议已取消）。", "No discussion (meeting cancelled).")}</p>}
            {(msgs.data ?? []).map((x) => {
              const a = x.agent_id ? agentById.get(x.agent_id) : null;
              return (
                <div key={x.id} className="flex gap-3">
                  <Avatar avatar={a?.avatar ?? "🤖"} color={a?.avatar_color} size="sm" />
                  <div className="min-w-0 flex-1 rounded-lg bg-surface-2/60 px-3 py-2">
                    <p className="text-xs"><b>{a?.name ?? "—"}</b> <span className="text-muted">· {lbl(loc, MEETING_PURPOSE, x.purpose)}</span></p>
                    <p className="whitespace-pre-line text-sm">{x.body}</p>
                    {x.task_id && <Link href={`/hq/tasks/${x.task_id}`} className="text-xs text-gold hover:underline">{T("查看任务 →", "Open task →")}</Link>}
                  </div>
                </div>
              );
            })}
          </CardBody>
        </Card>
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title={T("行动项（任务中心）", "Action items")} />
            <CardBody className="space-y-2 text-sm">
              {(tasks.data ?? []).length === 0 && decisions.length === 0 && <p className="text-muted">—</p>}
              {(tasks.data ?? []).map((t) => (
                <Link key={t.id} href={`/hq/tasks/${t.id}`} className="block rounded-lg border border-border p-2 hover:border-gold">
                  <p className="font-medium">{t.title}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                    <Badge tone={taskTone(t.status)}>{lbl(loc, TASK_STATUS, t.status)}</Badge>
                    <Badge tone={priorityTone(t.priority)}>{lbl(loc, PRIORITY, t.priority)}</Badge>
                    {t.assignee_agent_id && agentById.get(t.assignee_agent_id)?.name}{t.due_date ? ` · ${T("期限", "due")} ${formatDate(t.due_date)}` : ""}
                  </p>
                </Link>
              ))}
            </CardBody>
          </Card>
          {risks.length > 0 && (
            <Card>
              <CardHeader title={T("风险 / 需要注意", "Risks")} />
              <CardBody className="space-y-1.5 text-sm">
                {risks.map((r, i) => <p key={i} className="flex items-start gap-2"><Badge tone={priorityTone(r.priority)}>{lbl(loc, PRIORITY, r.priority)}</Badge>{r.text}</p>)}
              </CardBody>
            </Card>
          )}
          {m.minutes && (
            <Card>
              <CardHeader title={T("会议纪要", "Minutes")} />
              <CardBody><p className="whitespace-pre-line text-sm leading-relaxed">{m.minutes}</p></CardBody>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
