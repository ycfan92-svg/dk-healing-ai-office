"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { check, run, type ActionResult } from "@/lib/action";
import { firstError } from "@/lib/validation";
import { formatMoney } from "@/lib/money";
import { myDateIso } from "@/lib/utils";
import { parseNovaCommand, taskTitle } from "@/lib/hq/nova";
import { lbl, TASK_STATUS } from "@/lib/hq/labels";

const optText = (max = 2000) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const optUuid = z.string().uuid().optional().nullable().or(z.literal("").transform(() => null));
const optDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("").transform(() => null));
const list = z.string().optional().nullable().transform((v) => (v ? v.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean) : []));

function parse<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const p = schema.safeParse(raw);
  if (!p.success) throw new Error(firstError(p.error));
  return p.data;
}
const refresh = (...paths: string[]) => { for (const p of ["/hq", ...paths]) revalidatePath(p); };

// ---------------------------------------------------------------- divisions
const DivisionInput = z.object({
  name: z.string().trim().min(1).max(100),
  name_zh: optText(100),
  code: z.string().trim().regex(/^[a-z0-9_]+$/, "Code: lowercase letters, numbers, _").max(40).optional(),
  tagline_zh: optText(300),
  revenue_streams: list,
  guardrails_zh: optText(1000),
  monthly_target_myr: z.coerce.number().min(0).max(999_999_999).default(0),
  monthly_ai_budget_usd: z.coerce.number().min(0).max(100_000).default(0),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("").transform(() => undefined)),
  manager_agent_id: optUuid,
});

export async function saveDivision(id: string | null, raw: Record<string, string>): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    await assertCapability("hq.view");
    const v = parse(DivisionInput, raw);
    const supabase = await createClient();
    if (id) {
      const { code: _code, ...rest } = v;
      void _code;
      check(await supabase.from("business_divisions").update(rest).eq("id", id));
      refresh("/hq/divisions", `/hq/divisions/${id}`);
      return { id };
    }
    if (!v.code) throw new Error("Code is required");
    const row = check(await supabase.from("business_divisions").insert({ ...v, code: v.code }).select("id").single());
    refresh("/hq/divisions");
    return { id: row.id };
  });
}

export async function setDivisionStatus(id: string, status: "active" | "paused" | "archived"): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("hq.view");
    const supabase = await createClient();
    check(await supabase.from("business_divisions").update({ status }).eq("id", id));
    refresh("/hq/divisions", `/hq/divisions/${id}`);
    return undefined;
  });
}

/** Map an existing revenue category (business unit) to a division. */
export async function setUnitDivision(unitId: string, divisionId: string | null): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("hq.view");
    const supabase = await createClient();
    check(await supabase.from("business_units").update({ division_id: divisionId || null }).eq("id", unitId));
    refresh("/hq/divisions");
    if (divisionId) revalidatePath(`/hq/divisions/${divisionId}`);
    return undefined;
  });
}

// ---------------------------------------------------------------- AI employees (Founder only)
const AgentInput = z.object({
  name: z.string().trim().min(1).max(40),
  avatar: z.string().trim().min(1).max(16),
  avatar_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("").transform(() => undefined)),
  job_title: z.string().trim().min(1).max(120),
  job_title_zh: optText(120),
  department_id: z.string().uuid(),
  reports_to: optUuid,
  job_description: optText(3000),
  personality: optText(500),
  work_shift: z.enum(["morning", "evening", "night", "all_day"]),
  skills: list,
  kpis: list,
  escalation_rules: optText(1000),
  permission_level: z.coerce.number().int().min(1).max(3),
  monthly_ai_budget_usd: z.coerce.number().min(0).max(10_000).default(0),
});

export async function saveAgent(id: string, raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("hq.manage");
    const v = parse(AgentInput, raw);
    if (v.reports_to === id) throw new Error("An employee cannot report to themselves");
    const supabase = await createClient();
    check(await supabase.from("ai_agents").update(v).eq("id", id));
    refresh("/hq/agents", `/hq/agents/${id}`);
    return undefined;
  });
}

export async function setAgentTools(id: string, tools: string[]): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("hq.manage");
    const supabase = await createClient();
    const known = check(await supabase.from("hq_tools").select("key")).map((t) => t.key);
    check(await supabase.from("ai_agents").update({ tools: tools.filter((t) => known.includes(t)) }).eq("id", id));
    refresh(`/hq/agents/${id}`);
    return undefined;
  });
}

export async function setAgentActivation(id: string, activation: "active" | "registered" | "paused"): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("hq.manage");
    const supabase = await createClient();
    check(await supabase.from("ai_agents").update({ activation }).eq("id", id));
    refresh("/hq/agents", `/hq/agents/${id}`);
    return undefined;
  });
}

export async function addAgentMemory(agentId: string, raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("hq.view");
    const v = parse(z.object({ kind: z.enum(["short_term", "long_term"]), content: z.string().trim().min(1).max(4000), source: optText(200) }), raw);
    const supabase = await createClient();
    check(await supabase.from("ai_agent_memory").insert({
      agent_id: agentId, kind: v.kind, content: v.content, source: v.source ?? "Founder",
      expires_at: v.kind === "short_term" ? new Date(Date.now() + 7 * 86400_000).toISOString() : null, created_by: s.userId,
    }));
    refresh(`/hq/agents/${agentId}`);
    return undefined;
  });
}

// ---------------------------------------------------------------- tasks
const TaskInput = z.object({
  title: z.string().trim().min(1, "Title is required").max(300),
  objective: optText(5000),
  assignee_agent_id: optUuid,
  division_id: optUuid,
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  due_date: optDate,
  parent_task_id: optUuid,
  requires_approval: z.string().optional().transform((v) => v === "yes"),
  deliverables: optText(2000),
});

export async function createTask(raw: Record<string, string>): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const s = await assertCapability("hq.view");
    const v = parse(TaskInput, raw);
    const supabase = await createClient();
    let department_id: string | null = null;
    if (v.assignee_agent_id) {
      department_id = check(await supabase.from("ai_agents").select("department_id").eq("id", v.assignee_agent_id).single()).department_id;
    }
    const row = check(await supabase.from("hq_tasks").insert({ ...v, department_id, source: "manual", created_by: s.userId }).select("id").single());
    refresh("/hq/tasks");
    return { id: row.id };
  });
}

export async function updateTaskStatus(id: string, status: string, note?: string): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("hq.view");
    if (!Object.keys(TASK_STATUS).includes(status) || status === "waiting_approval") throw new Error("Invalid status");
    const supabase = await createClient();
    const patch: { status: string; result?: string } = { status };
    if (status === "completed" && note) patch.result = note;
    check(await supabase.from("hq_tasks").update(patch).eq("id", id));
    if (note) check(await supabase.from("hq_task_events").insert({ task_id: id, kind: "comment", body: note, actor_user_id: s.userId }));
    refresh("/hq/tasks", `/hq/tasks/${id}`);
    return undefined;
  });
}

export async function commentTask(id: string, body: string): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("hq.view");
    const text = body.trim();
    if (!text) throw new Error("Comment is empty");
    const supabase = await createClient();
    check(await supabase.from("hq_task_events").insert({ task_id: id, kind: "comment", body: text.slice(0, 4000), actor_user_id: s.userId }));
    revalidatePath(`/hq/tasks/${id}`);
    return undefined;
  });
}

export async function assignTask(id: string, agentId: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("hq.view");
    const supabase = await createClient();
    const a = check(await supabase.from("ai_agents").select("department_id").eq("id", agentId).single());
    check(await supabase.from("hq_tasks").update({ assignee_agent_id: agentId, department_id: a.department_id }).eq("id", id));
    refresh("/hq/tasks", `/hq/tasks/${id}`);
    return undefined;
  });
}

// ---------------------------------------------------------------- approvals
const ApprovalInput = z.object({
  title: z.string().trim().min(1).max(300),
  details: optText(5000),
  category: z.string().min(1),
  amount_myr: z.string().optional().transform((v) => (v ? Number(v) : null)),
});

export async function requestApproval(taskId: string | null, raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("hq.view");
    const v = parse(ApprovalInput, raw);
    const supabase = await createClient();
    let division_id: string | null = null, agent: string | null = null;
    if (taskId) {
      const t = check(await supabase.from("hq_tasks").select("division_id, assignee_agent_id").eq("id", taskId).single());
      division_id = t.division_id; agent = t.assignee_agent_id;
    }
    check(await supabase.from("hq_approval_requests").insert({ ...v, task_id: taskId, division_id, requested_by_agent_id: agent, requested_by_user_id: s.userId }));
    refresh("/hq/approvals", "/hq/tasks");
    if (taskId) revalidatePath(`/hq/tasks/${taskId}`);
    return undefined;
  });
}

export async function decideApproval(id: string, approve: boolean, note?: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("hq.manage");
    const supabase = await createClient();
    check(await supabase.from("hq_approval_requests").update({ status: approve ? "approved" : "rejected", decision_note: note?.trim() || null }).eq("id", id).eq("status", "pending"));
    refresh("/hq/approvals", "/hq/tasks");
    return undefined;
  });
}

// ---------------------------------------------------------------- knowledge base
const KnowledgeInput = z.object({
  category: z.string().min(1),
  title: z.string().trim().min(1).max(300),
  body: z.string().max(50_000).default(""),
  division_id: optUuid,
  source: optText(300),
  access_level: z.enum(["all_staff", "management", "finance", "owner"]).default("management"),
  valid_until: optDate,
});

export async function saveKnowledge(id: string | null, raw: Record<string, string>): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    await assertCapability("hq.view");
    const v = parse(KnowledgeInput, raw);
    const supabase = await createClient();
    if (id) {
      check(await supabase.from("hq_knowledge_docs").update(v).eq("id", id));
      refresh("/hq/knowledge", `/hq/knowledge/${id}`);
      return { id };
    }
    const row = check(await supabase.from("hq_knowledge_docs").insert(v).select("id").single());
    refresh("/hq/knowledge");
    return { id: row.id };
  });
}

export async function setKnowledgeStatus(id: string, status: "draft" | "approved" | "archived"): Promise<ActionResult> {
  return run(async () => {
    await assertCapability(status === "approved" ? "hq.manage" : "hq.view");
    const supabase = await createClient();
    check(await supabase.from("hq_knowledge_docs").update({ status }).eq("id", id));
    refresh("/hq/knowledge", `/hq/knowledge/${id}`);
    return undefined;
  });
}

// ---------------------------------------------------------------- automations
export async function runAutomation(code: string, dryRun: boolean): Promise<ActionResult<{ message: string; ok: boolean; details?: { title: string; objective: string | null; priority: string }[] }>> {
  return run(async () => {
    await assertCapability("hq.view");
    const supabase = await createClient();
    const res = check(await supabase.rpc("hq_run_automation", { p_code: code, p_dry_run: dryRun, p_trigger: dryRun ? "test" : "manual" })) as {
      ok: boolean; message?: string; error?: string; details?: { title: string; objective: string | null; priority: string }[];
    };
    refresh("/hq/automations", "/hq/tasks", "/hq/meetings", "/hq/office");
    if (!res.ok) throw new Error(res.error ?? "Failed");
    return { ok: true, message: res.message ?? "", details: res.details };
  });
}

export async function setAutomationStatus(id: string, status: "enabled" | "paused"): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("hq.manage");
    const supabase = await createClient();
    check(await supabase.from("hq_automations").update({ status, ...(status === "enabled" ? { consecutive_failures: 0 } : {}) }).eq("id", id));
    refresh("/hq/automations", `/hq/automations/${id}`);
    return undefined;
  });
}

// ---------------------------------------------------------------- AI cost settings & flags (Founder only)
const AiSettingsInput = z.object({
  daily_budget_usd: z.coerce.number().min(0).max(10_000),
  monthly_budget_usd: z.coerce.number().min(0).max(100_000),
  emergency_reserve_usd: z.coerce.number().min(0).max(10_000),
  tier1_model: z.string().trim().min(1).max(60),
  tier2_model: z.string().trim().min(1).max(60),
  tier3_model: z.string().trim().min(1).max(60),
  max_tokens_per_task: z.coerce.number().int().min(256).max(64000),
  max_agent_turns: z.coerce.number().int().min(1).max(20),
  briefing_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  quiet_hours_start: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  quiet_hours_end: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
});

export async function saveAiSettings(raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("hq.manage");
    const v = parse(AiSettingsInput, raw);
    const supabase = await createClient();
    check(await supabase.from("hq_ai_settings").update({ ...v, updated_by: s.userId, updated_at: new Date().toISOString() }).eq("id", 1));
    // keep the briefing automation in step with the chosen time
    check(await supabase.from("hq_automations").update({ run_at: v.briefing_time }).eq("code", "nova_daily_briefing"));
    refresh("/hq/ai-usage", "/hq/automations");
    return undefined;
  });
}

export async function setAiKillSwitch(enabled: boolean): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("hq.manage");
    if (enabled && !process.env.ANTHROPIC_API_KEY) throw new Error("AI 供应商尚未接入（Not Connected），不能开启 / AI provider is not connected");
    const supabase = await createClient();
    check(await supabase.from("hq_ai_settings").update({ ai_enabled: enabled, updated_by: s.userId }).eq("id", 1));
    check(await supabase.from("feature_flags").update({ enabled, updated_by: s.userId, updated_at: new Date().toISOString() }).eq("key", "hq.ai_runtime"));
    refresh("/hq/ai-usage");
    return undefined;
  });
}

export async function setFeatureFlag(key: string, enabled: boolean): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("hq.manage");
    if (!["hq", "hq.scheduler", "hq.virtual_office"].includes(key)) throw new Error("这个功能尚未完成，不能开启 / This feature is not available yet");
    const supabase = await createClient();
    check(await supabase.from("feature_flags").update({ enabled, updated_by: s.userId, updated_at: new Date().toISOString() }).eq("key", key));
    revalidatePath("/", "layout");
    return undefined;
  });
}

// ---------------------------------------------------------------- NOVA (Tier 0 — no paid AI)
export type NovaReply = { from: string; text: string; taskId?: string; link?: string };

export async function askNova(raw: string): Promise<ActionResult<NovaReply>> {
  return run(async () => {
    const s = await assertCapability("hq.view");
    const text = raw.trim().slice(0, 2000);
    if (!text) throw new Error("请输入指令 / Type a request");
    const supabase = await createClient();
    const agents = check(await supabase.from("ai_agents").select("id, employee_code, name, job_title, job_title_zh, department_id, activation"));
    const intent = parseNovaCommand(text, agents);
    const nova = "NOVA｜Executive Assistant";
    const today = myDateIso();

    if (intent.kind === "revenue") {
      const from = intent.period === "month" ? today.slice(0, 8) + "01" : intent.period === "yesterday" ? myDateIso(-1) : today;
      const to = intent.period === "yesterday" ? myDateIso(-1) : today;
      const rows = check(await supabase.rpc("division_performance", { p_from: from, p_to: to }));
      const { data: all } = await supabase.from("income_records").select("amount_myr").eq("is_void", false).gte("income_date", from).lte("income_date", to);
      const total = (all ?? []).reduce((a, r) => a + Number(r.amount_myr), 0);
      const assigned = rows.reduce((a, r) => a + Number(r.revenue), 0);
      const label = intent.period === "month" ? "本月至今" : intent.period === "yesterday" ? "昨天" : "今天";
      const lines = rows.map((r) => `· ${r.name}：${formatMoney(r.revenue)}`);
      if (Math.abs(total - assigned) >= 0.01) lines.push(`· 未归属品牌：${formatMoney(total - assigned)}`);
      return { from: nova, text: `${label}收入合计 ${formatMoney(total)}（已入账记录，扣除前）\n${lines.join("\n")}`, link: "/revenue" };
    }
    if (intent.kind === "unpaid") {
      const { data } = await supabase.from("v_sales_invoices").select("id, ref_no, customer_name, balance_due, currency, due_date, effective_status")
        .in("effective_status", ["issued", "unpaid", "partially_paid", "overdue"]).gt("balance_due", 0).order("due_date").limit(10);
      if (!data?.length) return { from: "FELIX｜Finance Manager", text: "目前没有未付款的销售发票。", link: "/sales-invoices" };
      const lines = data.map((r) => `· ${r.ref_no} ${r.customer_name}：${formatMoney(r.balance_due, r.currency ?? "MYR")}${r.effective_status === "overdue" ? `（逾期，${r.due_date} 到期）` : `（${r.due_date} 到期）`}`);
      return { from: "FELIX｜Finance Manager", text: `未付款发票 ${data.length} 张${data.length === 10 ? "（显示前 10 张）" : ""}：\n${lines.join("\n")}`, link: "/sales-invoices?status=overdue" };
    }
    if (intent.kind === "approvals") {
      const [hq, exp, cl] = await Promise.all([
        supabase.from("hq_approval_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("expenses").select("id", { count: "exact", head: true }).eq("status", "pending_approval").is("claim_id", null),
        supabase.from("claims").select("id", { count: "exact", head: true }).eq("status", "pending_approval"),
      ]);
      return { from: nova, text: `等待你批准：\n· 业务审批 ${hq.count ?? 0} 项\n· 支出 ${exp.count ?? 0} 笔\n· 报销 ${cl.count ?? 0} 项`, link: "/hq/approvals" };
    }
    if (intent.kind === "open_tasks" || intent.kind === "briefing") {
      const { data } = await supabase.from("hq_tasks").select("ref_no, title, priority, status, due_date")
        .not("status", "in", "(completed,cancelled,failed)").order("due_date", { ascending: true, nullsFirst: false }).limit(50);
      const rank: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
      data?.sort((a, b) => rank[a.priority] - rank[b.priority]).splice(8);
      const { data: brief } = await supabase.rpc("hq_build_briefing", { p_date: today });
      const b = brief as { yesterday_revenue: number; mtd_revenue: number; action_required: Record<string, number> } | null;
      const head = intent.kind === "briefing" && b
        ? `昨日收入 ${formatMoney(b.yesterday_revenue)} · 本月累计 ${formatMoney(b.mtd_revenue)}\n待批准：支出 ${b.action_required.expenses_pending}、报销 ${b.action_required.claims_pending}、业务 ${b.action_required.hq_approvals} · 逾期发票 ${b.action_required.overdue_invoices} 张\n`
        : "";
      const lines = (data ?? []).map((t) => `· ${t.ref_no} ${t.title}（${lbl("zh", TASK_STATUS, t.status)}${t.due_date ? `，期限 ${t.due_date}` : ""}）`);
      return { from: nova, text: head + (lines.length ? `未完成任务：\n${lines.join("\n")}` : "目前没有未完成的任务。"), link: "/hq/tasks" };
    }

    // Instruction → tracked task for the right employee
    const agent = agents.find((a) => a.employee_code === intent.agentCode) ?? agents.find((a) => a.employee_code === "AI-001")!;
    let divisionId: string | null = null;
    if (intent.divisionCode) {
      const { data: d } = await supabase.from("business_divisions").select("id").eq("code", intent.divisionCode).maybeSingle();
      divisionId = d?.id ?? null;
    }
    const title = (intent.meeting ? "安排会议：" : "") + taskTitle(text);
    const row = check(await supabase.from("hq_tasks").insert({
      title, objective: `Founder 指令：${text}`, assignee_agent_id: agent.id, department_id: agent.department_id, division_id: divisionId,
      priority: "normal", source: "nova", created_by: s.userId, created_by_agent_id: agents.find((a) => a.employee_code === "AI-001")?.id ?? null,
    }).select("id, ref_no").single());
    refresh("/hq/tasks");
    const notes: string[] = [];
    if (agent.activation !== "active") notes.push(`${agent.name} 目前未启用，任务会先放在待办，需要真人或启用后处理。`);
    if (intent.meeting) notes.push("AI 会议系统属于 Phase 3，尚未启用；已先建立任务。");
    notes.push("AI 模型尚未接入，这项任务需要真人跟进，或接入 AI 后由员工执行。");
    return {
      from: nova, taskId: row.id, link: `/hq/tasks/${row.id}`,
      text: `已建立任务 ${row.ref_no}，分派给 ${agent.name}（${agent.job_title_zh ?? agent.job_title}）。\n${notes.join("\n")}`,
    };
  });
}
