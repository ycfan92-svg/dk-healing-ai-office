/**
 * DK AI Headquarters (Phase 1) database tests: permissions, approvals, automation engine.
 * Run against a LOCAL Supabase stack:  DB_TESTS=1 npx vitest run tests/db
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const enabled = process.env.DB_TESTS === "1" && /localhost|127\.0\.0\.1/.test(url) && !!secret;
type DB = SupabaseClient<Database>;

const run = Math.random().toString(36).slice(2, 8);
const PW = "Test-Pass-" + run + "-2026";
const admin = enabled ? createClient<Database>(url, secret, { auth: { persistSession: false } }) : (null as unknown as DB);
const users: Record<string, { id: string; db: DB }> = {};

async function makeUser(key: string, role: string) {
  const email = `t.hq.${key}.${run}@dk.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true, user_metadata: { full_name: `HQ ${key}` }, app_metadata: { role } });
  if (error) throw error;
  const db = createClient<Database>(url, anon, { auth: { persistSession: false } });
  const s = await db.auth.signInWithPassword({ email, password: PW });
  if (s.error) throw s.error;
  users[key] = { id: data.user.id, db };
}
const ok = <T,>(r: { data: T; error: { message: string } | null }): NonNullable<T> => { if (r.error) throw new Error(r.error.message); return r.data as NonNullable<T>; };

describe.skipIf(!enabled)("AI headquarters: permissions & engine", () => {
  beforeAll(async () => {
    await makeUser("owner", "owner");
    await makeUser("fin", "finance_admin");
    await makeUser("emp", "employee");
    await makeUser("cs", "customer_service");
  });

  it("registers 33 agents and 4 divisions", async () => {
    expect(ok(await users.owner.db.from("ai_agents").select("id")).length).toBe(33);
    expect(ok(await users.owner.db.from("business_divisions").select("id")).length).toBe(4);
  });

  it("employees and customer service cannot see internal HQ / finance data (T06)", async () => {
    for (const who of ["emp", "cs"]) {
      const db = users[who].db;
      for (const t of ["ai_agents", "hq_tasks", "hq_automations", "hq_ai_settings", "hq_briefings", "hq_approval_requests", "hq_integrations"] as const) {
        expect(ok(await db.from(t).select("*").limit(5)), `${who} ${t}`).toHaveLength(0);
      }
      const b = await db.rpc("hq_build_briefing", { p_date: new Date().toISOString().slice(0, 10) });
      expect(b.error, `${who} briefing`).not.toBeNull();
      const r = await db.rpc("hq_run_automation", { p_code: "vera_duplicates", p_dry_run: true, p_trigger: "test" });
      expect(r.error?.message, `${who} run`).toMatch(/permission/);
      const due = await db.rpc("hq_run_due_automations");
      expect(due.error, `${who} scheduler`).not.toBeNull();
    }
  });

  it("only the Founder can change agents, AI settings and automations", async () => {
    const agent = ok(await admin.from("ai_agents").select("id, job_title").eq("employee_code", "AI-010").single());
    await users.fin.db.from("ai_agents").update({ job_title: "Hacked" }).eq("id", agent.id);
    await users.fin.db.from("hq_ai_settings").update({ ai_enabled: true }).eq("id", 1);
    expect(ok(await admin.from("ai_agents").select("job_title").eq("id", agent.id).single()).job_title).toBe(agent.job_title);
    expect(ok(await admin.from("hq_ai_settings").select("ai_enabled").eq("id", 1).single()).ai_enabled).toBe(false);
  });

  it("a rejected approval stops the task and it cannot continue (T13)", async () => {
    const task = ok(await users.fin.db.from("hq_tasks").insert({ title: `Refund ${run}`, source: "manual", created_by: users.fin.id, requires_approval: true }).select("id, status").single());
    const blocked = await users.fin.db.from("hq_tasks").update({ status: "in_progress" }).eq("id", task.id);
    expect(blocked.error?.message).toMatch(/approval/);
    const apr = ok(await users.fin.db.from("hq_approval_requests").insert({ title: `Refund ${run}`, category: "refund", task_id: task.id }).select("id").single());
    expect(ok(await admin.from("hq_tasks").select("status").eq("id", task.id).single()).status).toBe("waiting_approval");
    const finDecide = await users.fin.db.from("hq_approval_requests").update({ status: "approved" }).eq("id", apr.id);
    expect(finDecide.error?.message).toMatch(/Founder/);
    ok(await users.owner.db.from("hq_approval_requests").update({ status: "rejected", decision_note: "no" }).eq("id", apr.id));
    expect(ok(await admin.from("hq_tasks").select("status").eq("id", task.id).single()).status).toBe("blocked");
    const resume = await users.owner.db.from("hq_tasks").update({ status: "completed" }).eq("id", task.id);
    expect(resume.error?.message).toMatch(/approval/);
  });

  it("an approved request lets the task continue", async () => {
    const task = ok(await users.fin.db.from("hq_tasks").insert({ title: `Purchase ${run}`, source: "manual", created_by: users.fin.id }).select("id").single());
    const apr = ok(await users.fin.db.from("hq_approval_requests").insert({ title: `Purchase ${run}`, category: "purchase", task_id: task.id }).select("id").single());
    ok(await users.owner.db.from("hq_approval_requests").update({ status: "approved" }).eq("id", apr.id));
    expect(ok(await admin.from("hq_tasks").select("status").eq("id", task.id).single()).status).toBe("in_progress");
  });

  it("automation findings are de-duplicated and auto-close when resolved (T12)", async () => {
    const count = async () => ok(await admin.from("hq_tasks").select("id").like("dedupe_key", "olivia_company_profile:%").not("status", "in", "(completed,cancelled,failed)")).length;
    const r1 = ok(await users.owner.db.rpc("hq_run_automation", { p_code: "olivia_company_profile", p_dry_run: false, p_trigger: "test" })) as { ok: boolean };
    expect(r1.ok).toBe(true);
    const n1 = await count();
    expect(n1).toBeGreaterThan(0);
    ok(await users.owner.db.rpc("hq_run_automation", { p_code: "olivia_company_profile", p_dry_run: false, p_trigger: "test" }));
    expect(await count()).toBe(n1);
  });

  it("dry runs write nothing", async () => {
    const before = ok(await admin.from("hq_tasks").select("id")).length;
    const r = ok(await users.fin.db.rpc("hq_run_automation", { p_code: "vera_duplicates", p_dry_run: true, p_trigger: "test" })) as { ok: boolean };
    expect(r.ok).toBe(true);
    expect(ok(await admin.from("hq_tasks").select("id")).length).toBe(before);
  });

  it("templates that are not built cannot run or be enabled (no fake automation)", async () => {
    const tpl = ok(await admin.from("hq_automations").select("id, code").is("handler", null).limit(1).single());
    const r = await users.owner.db.rpc("hq_run_automation", { p_code: tpl.code, p_dry_run: true, p_trigger: "test" });
    expect(r.error?.message).toMatch(/尚未开发/);
    const e = await users.owner.db.from("hq_automations").update({ status: "enabled" }).eq("id", tpl.id);
    expect(e.error).not.toBeNull();
  });

  it("a failing automation is never marked complete; it retries then escalates to BYTE (T07)", async () => {
    const agent = ok(await admin.from("ai_agents").select("id").eq("employee_code", "AI-002").single());
    const code = `test_fail_${run}`;
    ok(await admin.from("hq_automations").insert({ code, name: "Failing test", name_zh: "失败测试", category: "system_security", agent_id: agent.id, frequency: "manual", handler: "hq_rule_does_not_exist", status: "enabled", retry_max: 2 }));
    const r1 = ok(await users.owner.db.rpc("hq_run_automation", { p_code: code, p_dry_run: false, p_trigger: "test" })) as { ok: boolean };
    expect(r1.ok).toBe(false);
    let a = ok(await admin.from("hq_automations").select("last_status, consecutive_failures, next_run_at").eq("code", code).single());
    expect(a.last_status).toBe("failed");
    expect(a.consecutive_failures).toBe(1);
    expect(new Date(a.next_run_at!).getTime()).toBeGreaterThan(Date.now());
    ok(await users.owner.db.rpc("hq_run_automation", { p_code: code, p_dry_run: false, p_trigger: "test" }));
    a = ok(await admin.from("hq_automations").select("last_status, consecutive_failures, next_run_at").eq("code", code).single());
    expect(a.consecutive_failures).toBe(2);
    const esc = ok(await admin.from("hq_tasks").select("assignee_agent_id, priority, status").eq("dedupe_key", `escalation:${code}`));
    expect(esc).toHaveLength(1);
    const byte = ok(await admin.from("ai_agents").select("id").eq("employee_code", "AI-025").single());
    expect(esc[0].assignee_agent_id).toBe(byte.id);
    expect(esc[0].priority).toBe("urgent");
    const runs = ok(await admin.from("hq_automation_runs").select("status").eq("automation_id", (await admin.from("hq_automations").select("id").eq("code", code).single()).data!.id));
    expect(runs.every((x) => x.status === "failed")).toBe(true);
    await admin.from("hq_automations").update({ status: "paused" }).eq("code", code);
  });

  it("standby: running automations makes no AI calls (T14)", async () => {
    expect(ok(await admin.from("hq_ai_usage_logs").select("id"))).toHaveLength(0);
    expect(ok(await admin.from("hq_ai_settings").select("ai_enabled").eq("id", 1).single()).ai_enabled).toBe(false);
  });

  it("unconnected services show Not Connected (T15)", async () => {
    const ints = ok(await users.owner.db.from("hq_integrations").select("key, status"));
    expect(ints.filter((i) => i.status === "connected").map((i) => i.key)).toEqual(["finance_core"]);
  });

  it("knowledge: only the Founder approves; edits create a version and need re-approval", async () => {
    const d = ok(await users.fin.db.from("hq_knowledge_docs").insert({ category: "refund_policy", title: `Refund ${run}`, body: "v1" }).select("id").single());
    const finApprove = await users.fin.db.from("hq_knowledge_docs").update({ status: "approved" }).eq("id", d.id);
    expect(finApprove.error?.message).toMatch(/Founder/);
    ok(await users.owner.db.from("hq_knowledge_docs").update({ status: "approved" }).eq("id", d.id));
    ok(await users.fin.db.from("hq_knowledge_docs").update({ body: "v2" }).eq("id", d.id));
    const after = ok(await admin.from("hq_knowledge_docs").select("status, version").eq("id", d.id).single());
    expect(after).toEqual({ status: "draft", version: 2 });
    expect(ok(await admin.from("hq_knowledge_versions").select("body").eq("doc_id", d.id))).toEqual([{ body: "v1" }]);
    expect(ok(await users.emp.db.from("hq_knowledge_docs").select("id").eq("id", d.id))).toHaveLength(0);
  });

  it("HQ records cannot be deleted", async () => {
    const t = ok(await users.fin.db.from("hq_tasks").insert({ title: `Keep ${run}`, source: "manual", created_by: users.fin.id }).select("id").single());
    await admin.from("hq_tasks").delete().eq("id", t.id);
    expect(ok(await admin.from("hq_tasks").select("id").eq("id", t.id))).toHaveLength(1);
  });

  it("the scheduler runs due automations server-side", async () => {
    const n = ok(await admin.rpc("hq_run_due_automations"));
    expect(typeof n).toBe("number");
  });
});
