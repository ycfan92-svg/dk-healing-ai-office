/**
 * Database workflow & permission tests. They run against a LOCAL Supabase stack
 * (npx supabase start) and create their own throw-away users/records.
 *   DB_TESTS=1 npx vitest run tests/db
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

async function makeUser(key: string, role: string, extra: Record<string, unknown> = {}) {
  const email = `t.${key}.${run}@dk.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true, user_metadata: { full_name: `Test ${key}` }, app_metadata: { role, ...extra } });
  if (error) throw error;
  const db = createClient<Database>(url, anon, { auth: { persistSession: false } });
  const s = await db.auth.signInWithPassword({ email, password: PW });
  if (s.error) throw s.error;
  users[key] = { id: data.user.id, db };
}
const ok = <T,>(r: { data: T; error: { message: string } | null }): NonNullable<T> => { if (r.error) throw new Error(r.error.message); return r.data as NonNullable<T>; };
const today = new Date().toISOString().slice(0, 10);

describe.skipIf(!enabled)("database workflows & permissions", () => {
  let categoryId = "";
  let accountId = "";

  beforeAll(async () => {
    await makeUser("owner", "owner");
    await makeUser("fin", "finance_admin");
    await makeUser("emp", "employee");
    await makeUser("emp2", "employee");
    await makeUser("acc", "accountant");
    await makeUser("cs", "customer_service");
    categoryId = ok(await users.fin.db.from("expense_categories").select("id").limit(1).single()).id;
    accountId = ok(await users.fin.db.from("financial_accounts").insert({ name: `Test bank ${run}`, account_type: "bank", currency: "MYR", opening_balance: 0, opening_date: "2020-01-01" }).select("id").single()).id;
  });

  const newExpense = (who: string, extra: Record<string, unknown> = {}) =>
    users[who].db.from("expenses").insert({
      transaction_date: today, vendor_name: `Vendor ${run}`, category_id: categoryId, currency: "MYR", original_amount: 100, exchange_rate: 1,
      funding_source: "personal", paid_by: users[who].id, ...extra,
    } as Database["public"]["Tables"]["expenses"]["Insert"]).select("id, status, amount_myr").single();

  it("roles come from Auth app_metadata", async () => {
    const p = ok(await admin.from("profiles").select("role").eq("id", users.fin.id).single());
    expect(p.role).toBe("finance_admin");
  });

  it("an employee cannot create an approved expense or approve one", async () => {
    const e = ok(await newExpense("emp", { status: "approved" }));
    expect(e.status).not.toBe("approved");
    const r = await users.emp.db.rpc("expense_decide", { p_expense: e.id, p_approve: true });
    expect(r.error?.message).toMatch(/Only Owner or Finance/);
  });

  it("an employee cannot change their own role", async () => {
    const r = await users.emp.db.from("profiles").update({ role: "owner" }).eq("id", users.emp.id);
    expect(r.error?.message).toMatch(/Only the Owner/);
  });

  it("employees only see their own expenses", async () => {
    const e = ok(await newExpense("emp"));
    const seen = ok(await users.emp2.db.from("expenses").select("id").eq("id", e.id));
    expect(seen).toHaveLength(0);
  });

  it("financial records cannot be deleted", async () => {
    const e = ok(await newExpense("fin", { funding_source: "company", paid_by: null }));
    await admin.from("expenses").delete().eq("id", e.id);
    const still = ok(await admin.from("expenses").select("id").eq("id", e.id));
    expect(still).toHaveLength(1);
  });

  it("a reimbursed claim's expense is counted once in P&L, and the claim adds nothing", async () => {
    const before = ok(await users.fin.db.rpc("expense_by_category", { p_from: today, p_to: today }));
    const total = (rows: { amount: number }[]) => rows.reduce((a, r) => a + Number(r.amount), 0);
    const e = ok(await newExpense("emp", { original_amount: 123.45 }));
    const claim = ok(await users.emp.db.from("claims").insert({ claimant_id: users.emp.id, created_by: users.emp.id }).select("id").single());
    ok(await users.emp.db.rpc("claim_set_expenses_wf", { p_claim: claim.id, p_expense_ids: [e.id] }));
    ok(await users.emp.db.rpc("claim_transition_wf", { p_claim: claim.id, p_to: "pending_approval" }));
    const selfApprove = await users.emp.db.rpc("claim_transition_wf", { p_claim: claim.id, p_to: "approved" });
    expect(selfApprove.error).toBeTruthy();
    ok(await users.fin.db.rpc("claim_transition_wf", { p_claim: claim.id, p_to: "approved" }));
    const noRef = await users.fin.db.rpc("claim_transition_wf", { p_claim: claim.id, p_to: "reimbursed" });
    expect(noRef.error).toBeTruthy();
    ok(await users.fin.db.rpc("claim_transition_wf", { p_claim: claim.id, p_to: "reimbursed", p_payment_reference: `PAY-${run}`, p_reimbursed_at: today, p_payment_account: accountId }));
    const after = ok(await users.fin.db.rpc("expense_by_category", { p_from: today, p_to: today }));
    expect(Math.round((total(after) - total(before)) * 100) / 100).toBe(123.45);
    const c = ok(await users.fin.db.from("claims").select("status, total_amount").eq("id", claim.id).single());
    expect(c.status).toBe("reimbursed");
    expect(Number(c.total_amount)).toBe(123.45);
  });

  it("internal transfers are not counted as cash in / out", async () => {
    const other = ok(await users.fin.db.from("financial_accounts").insert({ name: `Test cash ${run}`, account_type: "cash", currency: "MYR", opening_balance: 0, opening_date: "2020-01-01" }).select("id").single());
    const before = ok(await users.fin.db.rpc("dashboard_summary", { p_from: today, p_to: today })) as Record<string, number>;
    ok(await users.fin.db.rpc("create_transfer", { p_from: accountId, p_to: other.id, p_date: today, p_amount: 500, p_to_amount: 500, p_description: "test", p_reference: run }));
    const after = ok(await users.fin.db.rpc("dashboard_summary", { p_from: today, p_to: today })) as Record<string, number>;
    expect(Number(after.cash_in)).toBe(Number(before.cash_in));
    expect(Number(after.cash_out)).toBe(Number(before.cash_out));
  });

  it("a booked expense cannot have its amount changed", async () => {
    const e = ok(await newExpense("fin", { funding_source: "company", paid_by: null, status: "approved" }));
    ok(await users.fin.db.rpc("accountant_review_wf", { p_entity_type: "expense", p_entity_id: e.id, p_accounting_status: "booked" }));
    const r = await users.fin.db.from("expenses").update({ original_amount: 999 }).eq("id", e.id);
    expect(r.error).toBeTruthy();
  });

  it("void expenses leave P&L", async () => {
    const e = ok(await newExpense("fin", { funding_source: "company", paid_by: null, status: "approved", original_amount: 77.7 }));
    const sum = async () => (ok(await users.fin.db.rpc("expense_by_category", { p_from: today, p_to: today })) as { amount: number }[]).reduce((a, r) => a + Number(r.amount), 0);
    const before = await sum();
    ok(await users.fin.db.rpc("void_expense", { p_expense: e.id, p_reason: "test" }));
    expect(Math.round((before - (await sum())) * 100) / 100).toBe(77.7);
  });

  it("accountants only see records that were sent to them", async () => {
    const e = ok(await newExpense("fin", { funding_source: "company", paid_by: null, status: "approved" }));
    expect(ok(await users.acc.db.from("expenses").select("id").eq("id", e.id))).toHaveLength(0);
    const sub = ok(await users.fin.db.from("accountant_submissions").insert({ title: `T ${run}`, scope_type: "selection", recipient_ids: [users.acc.id] }).select("id").single());
    ok(await users.fin.db.from("accountant_submission_items").insert({ submission_id: sub.id, entity_type: "expense", entity_id: e.id }));
    expect(ok(await users.acc.db.from("accountant_submissions").select("id").eq("id", sub.id))).toHaveLength(0); // drafts hidden
    ok(await users.fin.db.rpc("mark_submission_sent_wf", { p_submission: sub.id }));
    expect(ok(await users.acc.db.from("expenses").select("id").eq("id", e.id))).toHaveLength(1);
    const st = ok(await users.fin.db.from("expenses").select("accounting_status").eq("id", e.id).single());
    expect(st.accounting_status).toBe("pending_review");
    // accountant may change accounting fields only, not the amount
    const r = await users.acc.db.from("expenses").update({ original_amount: 1 }).eq("id", e.id).select("id");
    expect(r.error || (r.data ?? []).length === 0).toBeTruthy();
  });

  it("customer service cannot see expenses or claims, but can see customers", async () => {
    expect(ok(await users.cs.db.from("expenses").select("id").limit(5))).toHaveLength(0);
    expect(ok(await users.cs.db.from("claims").select("id").limit(5))).toHaveLength(0);
    expect(ok(await users.cs.db.from("financial_accounts").select("id").limit(5))).toHaveLength(0);
    const c = await users.cs.db.from("customers").insert({ full_name: `Cust ${run}` }).select("id").single();
    expect(c.error).toBeNull();
  });

  it("a user cannot mark an invoice as LHDN-validated", async () => {
    const inv = ok(await users.fin.db.from("sales_invoices").insert({ customer_name: `C ${run}`, invoice_date: today, currency: "MYR", exchange_rate: 1 }).select("id").single());
    await users.fin.db.from("sales_invoices").update({ einvoice_status: "validated" }).eq("id", inv.id);
    const row = ok(await admin.from("sales_invoices").select("einvoice_status").eq("id", inv.id).single());
    expect(row.einvoice_status).not.toBe("validated");
  });

  it("invoice payments create revenue once and a bank line; voiding reverses both", async () => {
    const inv = ok(await users.fin.db.from("sales_invoices").insert({ customer_name: `C2 ${run}`, invoice_date: today, currency: "MYR", exchange_rate: 1 }).select("id").single());
    ok(await users.fin.db.from("sales_invoice_items").insert({ invoice_id: inv.id, position: 1, description: "Service", quantity: 1, unit_price: 300 }));
    ok(await users.fin.db.rpc("issue_sales_invoice", { p_invoice: inv.id }));
    const pay = ok(await users.fin.db.from("invoice_payments").insert({ invoice_id: inv.id, kind: "payment", payment_date: today, amount: 300, method: "bank_transfer", reference: `R-${run}`, deposit_account_id: accountId }).select("id").single());
    const inc = ok(await users.fin.db.from("income_records").select("amount_myr, is_void").eq("invoice_id", inv.id));
    expect(inc).toHaveLength(1);
    expect(Number(inc[0].amount_myr)).toBe(300);
    const st = ok(await users.fin.db.from("sales_invoices").select("status").eq("id", inv.id).single());
    expect(st.status).toBe("paid");
    ok(await users.fin.db.from("invoice_payments").update({ is_void: true, void_reason: "test" }).eq("id", pay.id));
    const inc2 = ok(await users.fin.db.from("income_records").select("is_void").eq("invoice_id", inv.id));
    expect(inc2.every((r) => r.is_void)).toBe(true);
    const bank = ok(await users.fin.db.from("bank_transactions").select("is_void").eq("matched_id", inv.id));
    expect(bank.every((b) => b.is_void)).toBe(true);
  });

  it("the same supplier invoice number cannot be recorded twice", async () => {
    const row = { supplier_name: `Sup ${run}`, supplier_invoice_number: "INV-1", invoice_date: today, currency: "MYR", exchange_rate: 1, total_amount: 10 };
    ok(await users.fin.db.from("supplier_invoices").insert(row));
    const dup = await users.fin.db.from("supplier_invoices").insert(row);
    expect(dup.error?.code).toBe("23505");
  });

  it("only the owner can read audit logs", async () => {
    expect(ok(await users.fin.db.from("audit_logs").select("id").limit(1))).toHaveLength(0);
    expect((ok(await users.owner.db.from("audit_logs").select("id").limit(1)) ?? []).length).toBe(1);
  });
});
