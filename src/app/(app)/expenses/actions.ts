"use server";
import { revalidatePath } from "next/cache";
import { assertCapability, assertSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ExpenseInput, firstError } from "@/lib/validation";
import { check, run, type ActionResult } from "@/lib/action";
import { isFinance } from "@/lib/permissions";
import type { Database } from "@/lib/database.types";

type ExpenseUpdate = Database["public"]["Tables"]["expenses"]["Update"];

export type Duplicate = { expense_id: string; ref_no: string; vendor_name: string; transaction_date: string; original_amount: number; currency: string; reasons: string[] };

async function findDuplicates(input: { vendor: string; date: string; amount: number; currency: string; receipt?: string | null; invoice?: string | null; sha256?: string | null; exclude?: string }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("find_duplicate_expenses", {
    p_sha256: input.sha256 ?? "", p_vendor: input.vendor, p_date: input.date, p_amount: input.amount, p_currency: input.currency,
    p_receipt_number: input.receipt ?? "", p_invoice_number: input.invoice ?? "", p_exclude: input.exclude,
  });
  return (data ?? []) as Duplicate[];
}

export async function createExpense(raw: unknown, attachmentIds: string[] = []): Promise<ActionResult<{ id: string; duplicates?: Duplicate[] }>> {
  return run(async () => {
    const s = await assertCapability("expenses.create");
    const parsed = ExpenseInput.safeParse(raw);
    if (!parsed.success) throw new Error(firstError(parsed.error));
    const v = parsed.data;
    const supabase = await createClient();

    if (!v.confirm_duplicate) {
      const dups = await findDuplicates({ vendor: v.vendor_name, date: v.transaction_date, amount: v.original_amount, currency: v.currency, receipt: v.receipt_number, invoice: v.invoice_number });
      if (dups.length) return { id: "", duplicates: dups };
    }
    const fin = isFinance(s.role);
    const paidBy = v.funding_source === "personal" ? (fin ? v.paid_by || s.userId : s.userId) : (v.paid_by || null);
    const status = v.save_as_draft ? "draft" : fin ? "approved" : v.funding_source === "personal" ? "draft" : "pending_approval";

    const row = check(await supabase.from("expenses").insert({
      transaction_date: v.transaction_date, vendor_name: v.vendor_name, category_id: v.category_id, description: v.description,
      currency: v.currency, original_amount: v.original_amount, exchange_rate: v.currency === "MYR" ? 1 : v.exchange_rate, tax_amount: v.tax_amount,
      receipt_number: v.receipt_number, invoice_number: v.invoice_number, payment_method: v.payment_method ?? null,
      funding_source: v.funding_source, paid_by: paidBy, payment_account_id: fin && v.funding_source === "company" ? v.payment_account_id : null,
      related_project: v.related_project, status, ai_extracted: !!v.ai_extracted, created_by: s.userId,
      approved_by: status === "approved" ? s.userId : null, approved_at: status === "approved" ? new Date().toISOString() : null,
    }).select("id").single());

    if (attachmentIds.length) {
      check(await supabase.from("attachments").update({ entity_type: "expense", entity_id: row.id }).in("id", attachmentIds).eq("uploaded_by", s.userId));
    }
    revalidatePath("/expenses");
    revalidatePath("/overview");
    return { id: row.id };
  });
}

export async function updateExpense(id: string, raw: unknown): Promise<ActionResult<{ id: string; duplicates?: Duplicate[] }>> {
  return run(async () => {
    const s = await assertSession();
    const parsed = ExpenseInput.safeParse(raw);
    if (!parsed.success) throw new Error(firstError(parsed.error));
    const v = parsed.data;
    const supabase = await createClient();
    if (!v.confirm_duplicate) {
      const dups = await findDuplicates({ vendor: v.vendor_name, date: v.transaction_date, amount: v.original_amount, currency: v.currency, receipt: v.receipt_number, invoice: v.invoice_number, exclude: id });
      if (dups.length) return { id, duplicates: dups };
    }
    const fin = isFinance(s.role);
    const patch: ExpenseUpdate = {
      transaction_date: v.transaction_date, vendor_name: v.vendor_name, category_id: v.category_id, description: v.description,
      currency: v.currency, original_amount: v.original_amount, exchange_rate: v.currency === "MYR" ? 1 : v.exchange_rate, tax_amount: v.tax_amount,
      receipt_number: v.receipt_number, invoice_number: v.invoice_number, payment_method: v.payment_method ?? null,
      funding_source: v.funding_source, related_project: v.related_project,
    };
    if (fin) {
      patch.paid_by = v.funding_source === "personal" ? v.paid_by || s.userId : v.paid_by || null;
      patch.payment_account_id = v.funding_source === "company" ? v.payment_account_id : null;
    } else if (v.funding_source === "personal") {
      patch.paid_by = s.userId;
    }
    const { data, error } = await supabase.from("expenses").update(patch).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("This expense can no longer be edited (it may be approved, booked or in a submitted claim).");
    revalidatePath(`/expenses/${id}`);
    revalidatePath("/expenses");
    return { id };
  });
}

export async function decideExpense(id: string, approve: boolean, reason?: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("expenses.approve");
    const supabase = await createClient();
    check(await supabase.rpc("expense_decide", { p_expense: id, p_approve: approve, p_reason: reason }));
    revalidatePath(`/expenses/${id}`);
    revalidatePath("/expenses");
    return undefined;
  });
}

export async function voidExpense(id: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    await assertSession();
    const supabase = await createClient();
    check(await supabase.rpc("void_expense", { p_expense: id, p_reason: reason }));
    revalidatePath(`/expenses/${id}`);
    revalidatePath("/expenses");
    return undefined;
  });
}

/** Correction workflow for booked/locked records: void original + create corrected copy linked to it. */
export async function correctExpense(id: string, raw: unknown, reason: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const s = await assertCapability("expenses.approve");
    const parsed = ExpenseInput.safeParse({ ...(raw as object), confirm_duplicate: true });
    if (!parsed.success) throw new Error(firstError(parsed.error));
    const v = parsed.data;
    const supabase = await createClient();
    const orig = check(await supabase.from("expenses").select("*").eq("id", id).single());
    if (orig.claim_id) {
      const { data: c } = await supabase.from("claims").select("status").eq("id", orig.claim_id).single();
      if (c && ["reimbursed", "closed"].includes(c.status)) throw new Error("Reimbursed expenses cannot be corrected here — ask the Accountant to post an adjustment.");
    }
    check(await supabase.rpc("void_expense", { p_expense: id, p_reason: `Corrected: ${reason}` }));
    const row = check(await supabase.from("expenses").insert({
      transaction_date: v.transaction_date, vendor_name: v.vendor_name, category_id: v.category_id, description: v.description,
      currency: v.currency, original_amount: v.original_amount, exchange_rate: v.currency === "MYR" ? 1 : v.exchange_rate, tax_amount: v.tax_amount,
      receipt_number: v.receipt_number, invoice_number: v.invoice_number, payment_method: v.payment_method ?? null,
      funding_source: v.funding_source, paid_by: orig.paid_by, payment_account_id: orig.payment_account_id, related_project: v.related_project,
      status: "approved", approved_by: s.userId, approved_at: new Date().toISOString(), created_by: s.userId, corrects_expense_id: id,
    }).select("id").single());
    // Link the same receipt files to the correction record (originals stay on the voided record for audit)
    const atts = check(await supabase.from("attachments").select("storage_path, processed_path, file_name, mime_type, size_bytes, sha256, kind").eq("entity_type", "expense").eq("entity_id", id).eq("is_current", true));
    if (atts.length) {
      check(await supabase.from("attachments").insert(atts.map((a) => ({ ...a, entity_type: "expense", entity_id: row.id, uploaded_by: s.userId }))));
    }
    revalidatePath("/expenses");
    return { id: row.id };
  });
}
