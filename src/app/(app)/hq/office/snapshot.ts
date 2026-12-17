import "server-only";
import { createClient } from "@/lib/supabase/server";
import { myDateIso } from "@/lib/utils";
import type { OfficeAgent } from "@/lib/hq/office/state";

export type OfficeEvent = {
  id: string; at: string; kind: string; to_status: string | null; body: string | null;
  actor: string | null; task_id: string; ref_no: string | null; title: string | null; assignee: string | null; auto_closed: boolean;
};
export type OfficeTask = { id: string; ref_no: string | null; title: string; status: string; priority: string; assignee: string | null; due_date: string | null };
export type OfficeMeeting = { id: string; ref_no: string | null; kind: string; title: string; room_code: string | null; chair: string | null; participants: string[]; ended_at: string | null };
export type OfficeHandover = { id: string; to_shift: string; title: string; body: string; created_at: string } | null;
export type OfficeSnapshot = {
  meetings: OfficeMeeting[];
  handover: OfficeHandover;
  at: string;
  agents: OfficeAgent[];
  tasks: OfficeTask[];
  events: OfficeEvent[];
  pendingApprovals: number;
  security: { ok: boolean; open: number };
  divisions: { id: string; code: string; name: string }[];
};

const PRIO: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const ACTIVE_FIRST: Record<string, number> = { in_progress: 0, under_review: 1, waiting_approval: 2, waiting_data: 3, blocked: 4, assigned: 5, new: 6, reopened: 7 };

/** Everything the virtual office shows, read from real records (RLS applies: Owner / Finance only). */
export async function loadOfficeSnapshot(): Promise<OfficeSnapshot> {
  const supabase = await createClient();
  const todayStart = new Date(`${myDateIso()}T00:00:00+08:00`).toISOString();
  const monthStart = new Date(`${myDateIso().slice(0, 8)}01T00:00:00+08:00`).toISOString();
  const nowIso = new Date().toISOString();
  const [agentsRes, depts, open, done, autos, events, approvals, usage, divisions, meetingsRes, handoverRes] = await Promise.all([
    supabase.from("ai_agents").select("id, employee_code, name, avatar, avatar_color, job_title, job_title_zh, department_id, activation, is_npc, work_shift").order("sort_order"),
    supabase.from("hq_departments").select("id, code"),
    supabase.from("hq_tasks").select("id, ref_no, title, status, priority, assignee_agent_id, due_date, created_by_agent_id").not("status", "in", "(completed,cancelled,failed)").order("created_at", { ascending: false }).limit(800),
    supabase.from("hq_tasks").select("assignee_agent_id").eq("status", "completed").eq("auto_closed", false).gte("completed_at", todayStart).limit(2000),
    supabase.from("hq_automations").select("agent_id").eq("status", "enabled").gt("consecutive_failures", 0),
    supabase.from("hq_task_events").select("id, kind, body, to_status, created_at, actor_agent_id, task_id, hq_tasks(ref_no, title, assignee_agent_id, auto_closed)").order("created_at", { ascending: false }).limit(25),
    supabase.from("hq_approval_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("hq_ai_usage_logs").select("agent_id, cost_usd").gte("created_at", monthStart).limit(5000),
    supabase.from("business_divisions").select("id, code, name").order("sort_order"),
    supabase.from("hq_meetings").select("id, ref_no, kind, title, room_code, chair_agent_id, participant_ids, ended_at").eq("status", "in_progress").gt("ended_at", nowIso).order("started_at").limit(10),
    supabase.from("hq_shift_handovers").select("id, to_shift, title, body, created_at").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const meetings: OfficeMeeting[] = (meetingsRes.data ?? []).map((m) => ({ id: m.id, ref_no: m.ref_no, kind: m.kind, title: m.title, room_code: m.room_code, chair: m.chair_agent_id, participants: m.participant_ids ?? [], ended_at: m.ended_at }));
  const deptCode = new Map((depts.data ?? []).map((d) => [d.id, d.code]));
  const counts = new Map<string, Record<string, number>>();
  const bump = (id: string | null, k: string) => { if (!id) return; const c = counts.get(id) ?? {}; c[k] = (c[k] ?? 0) + 1; counts.set(id, c); };
  for (const t of open.data ?? []) { bump(t.assignee_agent_id, t.status); bump(t.assignee_agent_id, "open"); }
  for (const a of autos.data ?? []) bump(a.agent_id, "failing");
  for (const m of meetings) for (const p of m.participants) bump(p, "in_meeting");
  const doneBy = new Map<string, number>();
  for (const t of done.data ?? []) if (t.assignee_agent_id) doneBy.set(t.assignee_agent_id, (doneBy.get(t.assignee_agent_id) ?? 0) + 1);
  const cost = new Map<string, number>();
  for (const u of usage.data ?? []) if (u.agent_id) cost.set(u.agent_id, (cost.get(u.agent_id) ?? 0) + Number(u.cost_usd));
  const tasks: OfficeTask[] = (open.data ?? []).map((t) => ({ id: t.id, ref_no: t.ref_no, title: t.title, status: t.status, priority: t.priority, assignee: t.assignee_agent_id, due_date: t.due_date }));
  const currentFor = (id: string) => tasks.filter((t) => t.assignee === id)
    .sort((a, b) => (ACTIVE_FIRST[a.status] ?? 9) - (ACTIVE_FIRST[b.status] ?? 9) || (PRIO[a.priority] ?? 9) - (PRIO[b.priority] ?? 9))[0] ?? null;

  const agents: OfficeAgent[] = (agentsRes.data ?? []).map((a) => {
    const cur = currentFor(a.id);
    return {
      id: a.id, code: a.employee_code, name: a.name, avatar: a.avatar, color: a.avatar_color,
      title: a.job_title, title_zh: a.job_title_zh, department: deptCode.get(a.department_id) ?? null,
      activation: a.activation, is_npc: a.is_npc, work_shift: a.work_shift,
      counts: counts.get(a.id) ?? {},
      current: cur ? { id: cur.id, ref_no: cur.ref_no, title: cur.title, status: cur.status } : null,
      doneToday: doneBy.get(a.id) ?? 0,
      aiCostMonth: cost.get(a.id) ?? 0,
    };
  });
  const watchers = new Set(agents.filter((a) => ["AI-024", "AI-025", "AI-029"].includes(a.code)).map((a) => a.id));
  const secOpen = tasks.filter((t) => t.priority === "urgent" && t.assignee && watchers.has(t.assignee)).length + (autos.data?.length ?? 0);

  return {
    at: new Date().toISOString(),
    agents,
    tasks,
    events: (events.data ?? []).map((e) => {
      const t = e.hq_tasks as unknown as { ref_no: string | null; title: string; assignee_agent_id: string | null; auto_closed: boolean } | null;
      return { id: e.id, at: e.created_at, kind: e.kind, to_status: e.to_status, body: e.body, actor: e.actor_agent_id, task_id: e.task_id,
               ref_no: t?.ref_no ?? null, title: t?.title ?? null, assignee: t?.assignee_agent_id ?? null, auto_closed: !!t?.auto_closed };
    }),
    pendingApprovals: approvals.count ?? 0,
    security: { ok: secOpen === 0, open: secOpen },
    divisions: divisions.data ?? [],
    meetings,
    handover: handoverRes.data ?? null,
  };
}
