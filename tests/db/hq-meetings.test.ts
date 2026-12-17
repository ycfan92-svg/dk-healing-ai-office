/**
 * DK AI Headquarters (Phase 3) database tests: automated meetings and shift handover.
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
  const email = `t.mtg.${key}.${run}@dk.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true, user_metadata: { full_name: `MTG ${key}` }, app_metadata: { role } });
  if (error) throw error;
  const db = createClient<Database>(url, anon, { auth: { persistSession: false } });
  const s = await db.auth.signInWithPassword({ email, password: PW });
  if (s.error) throw s.error;
  users[key] = { id: data.user.id, db };
}
const ok = <T,>(r: { data: T; error: { message: string } | null }): NonNullable<T> => { if (r.error) throw new Error(r.error.message); return r.data as NonNullable<T>; };
type RunResult = { ok: boolean; message?: string; findings?: number; error?: string };
const runAuto = async (db: DB, code: string, dry = false) =>
  ok(await db.rpc("hq_run_automation", { p_code: code, p_dry_run: dry, p_trigger: "test" })) as unknown as RunResult;

describe.skipIf(!enabled)("AI headquarters: meetings & shift handover", () => {
  beforeAll(async () => {
    await makeUser("owner", "owner");
    await makeUser("emp", "employee");
    await makeUser("cs", "customer_service");
  });

  it("a meeting with nothing to discuss is cancelled, once per day, and creates no tasks", async () => {
    const before = ok(await admin.from("hq_tasks").select("id")).length;
    const r1 = await runAuto(users.owner.db, "meeting_creative");
    expect(r1.ok).toBe(true);
    const r2 = await runAuto(users.owner.db, "meeting_creative");
    expect(r2.ok).toBe(true);
    const today = new Date().toISOString().slice(0, 10);
    const cancelled = ok(await admin.from("hq_meetings").select("id, cancel_reason").eq("kind", "creative").eq("status", "cancelled").gte("created_at", today));
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].cancel_reason).toMatch(/取消/);
    expect(ok(await admin.from("hq_tasks").select("id")).length).toBe(before);
  });

  it("dry runs preview the agenda without writing a meeting or tasks", async () => {
    const m = ok(await admin.from("hq_meetings").select("id")).length;
    const t = ok(await admin.from("hq_tasks").select("id")).length;
    const r = await runAuto(users.owner.db, "meeting_administration", true);
    expect(r.ok).toBe(true);
    expect(r.findings).toBeGreaterThan(0);
    expect(ok(await admin.from("hq_meetings").select("id")).length).toBe(m);
    expect(ok(await admin.from("hq_tasks").select("id")).length).toBe(t);
  });

  it("a real meeting records a transcript, minutes and action items linked to existing tasks (no duplicates)", async () => {
    ok(await users.owner.db.rpc("hq_run_automation", { p_code: "olivia_company_profile", p_dry_run: false, p_trigger: "test" }));
    const open = async () => ok(await admin.from("hq_tasks").select("id, meeting_id").like("dedupe_key", "olivia_company_profile:%").not("status", "in", "(completed,cancelled,failed)"));
    const n = (await open()).length;
    expect(n).toBeGreaterThan(0);
    const r = await runAuto(users.owner.db, "meeting_administration");
    expect(r.ok).toBe(true);
    const m = ok(await admin.from("hq_meetings").select("*").eq("kind", "administration").eq("status", "in_progress").order("created_at", { ascending: false }).limit(1).single());
    expect(m.minutes).toMatch(/决定及行动项/);
    expect((m.agenda as unknown[]).length).toBe(n);
    const after = await open();
    expect(after.length).toBe(n);
    expect(after.every((t) => t.meeting_id === m.id)).toBe(true);
    const msgs = ok(await admin.from("hq_meeting_messages").select("purpose").eq("meeting_id", m.id));
    expect(msgs.some((x) => x.purpose === "delegate_task")).toBe(true);
    // Running the department's own check afterwards does not duplicate the tasks.
    ok(await users.owner.db.rpc("hq_run_automation", { p_code: "olivia_company_profile", p_dry_run: false, p_trigger: "test" }));
    expect((await open()).length).toBe(n);
  });

  it("shift handover is saved once per shift and updated on re-run", async () => {
    const r1 = await runAuto(users.owner.db, "shift_handover");
    expect(r1.ok).toBe(true);
    expect(r1.message).toMatch(/交班/);
    const n1 = ok(await admin.from("hq_shift_handovers").select("id")).length;
    await runAuto(users.owner.db, "shift_handover");
    expect(ok(await admin.from("hq_shift_handovers").select("id")).length).toBe(n1);
    const h = ok(await users.owner.db.from("hq_shift_handovers").select("body, summary").limit(1).single());
    expect(h.body).toMatch(/交班/);
  });

  it("employees and customer service cannot see meetings or handovers", async () => {
    for (const who of ["emp", "cs"]) {
      for (const t of ["hq_meetings", "hq_meeting_messages", "hq_shift_handovers"] as const) {
        expect(ok(await users[who].db.from(t).select("id").limit(5)), `${who} ${t}`).toHaveLength(0);
      }
      const r = await users[who].db.rpc("hq_run_automation", { p_code: "meeting_finance", p_dry_run: true, p_trigger: "test" });
      expect(r.error?.message).toMatch(/permission/);
    }
  });

  it("meetings and handovers cannot be deleted; nobody can write them directly", async () => {
    const m = ok(await admin.from("hq_meetings").select("id").limit(1).single());
    await admin.from("hq_meetings").delete().eq("id", m.id);
    expect(ok(await admin.from("hq_meetings").select("id").eq("id", m.id))).toHaveLength(1);
    const ins = await users.owner.db.from("hq_meetings").insert({ ref_no: "X", kind: "executive", title: "fake" } as never);
    expect(ins.error).not.toBeNull();
  });
});
