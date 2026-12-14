"use server";
import { revalidatePath } from "next/cache";
import { assertCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { check, run, type ActionResult } from "@/lib/action";
import { firstError, PaymentInput, SupplierInvoiceInput } from "@/lib/validation";

export async function saveSupplierInvoice(id: string | null, raw: unknown, attachmentIds: string[] = []): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const s = await assertCapability("supplier_invoices.manage");
    const p = SupplierInvoiceInput.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const v = { ...p.data, exchange_rate: p.data.currency === "MYR" ? 1 : p.data.exchange_rate };
    const supabase = await createClient();
    let rowId = id;
    if (!rowId) {
      const { data, error } = await supabase.from("supplier_invoices").insert({ ...v, created_by: s.userId }).select("id").single();
      if (error?.code === "23505") throw new Error("This supplier invoice number is already recorded for this supplier (duplicate).");
      if (error) throw new Error(error.message);
      rowId = data.id;
    } else {
      check(await supabase.from("supplier_invoices").update(v).eq("id", rowId));
    }
    if (attachmentIds.length) check(await supabase.from("attachments").update({ entity_type: "supplier_invoice", entity_id: rowId }).in("id", attachmentIds).eq("uploaded_by", s.userId));
    revalidatePath("/supplier-invoices");
    return { id: rowId };
  });
}

export async function recordSupplierPayment(id: string, raw: unknown): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("supplier_invoices.manage");
    const p = PaymentInput.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const v = p.data;
    const supabase = await createClient();
    check(await supabase.from("supplier_payments").insert({ supplier_invoice_id: id, payment_date: v.payment_date, amount: v.amount, method: v.method, reference: v.reference, payment_account_id: v.account_id, notes: v.notes, created_by: s.userId }));
    revalidatePath(`/supplier-invoices/${id}`);
    revalidatePath("/overview");
    return undefined;
  });
}

/** Recognise the supplier invoice as a company expense — exactly once (linked both ways). */
export async function createExpenseFromSupplierInvoice(id: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const s = await assertCapability("supplier_invoices.manage");
    const supabase = await createClient();
    const si = check(await supabase.from("supplier_invoices").select("*").eq("id", id).single());
    if (si.expense_id) throw new Error("An expense has already been recorded for this supplier invoice");
    if (!si.category_id) throw new Error("Set an expense category on the supplier invoice first");
    const exp = check(await supabase.from("expenses").insert({
      transaction_date: si.invoice_date, vendor_name: si.supplier_name, category_id: si.category_id, description: si.description ?? `Supplier invoice ${si.supplier_invoice_number}`,
      currency: si.currency, original_amount: si.total_amount, exchange_rate: si.exchange_rate, tax_amount: si.tax_amount, invoice_number: si.supplier_invoice_number,
      funding_source: "company", status: "approved", approved_by: s.userId, approved_at: new Date().toISOString(), created_by: s.userId, supplier_invoice_id: si.id,
    }).select("id").single());
    check(await supabase.from("supplier_invoices").update({ expense_id: exp.id }).eq("id", id));
    // Share the supplier invoice documents with the expense so it is not flagged as missing a receipt
    const atts = check(await supabase.from("attachments").select("storage_path, processed_path, file_name, mime_type, size_bytes, sha256, kind").eq("entity_type", "supplier_invoice").eq("entity_id", id).eq("is_current", true));
    if (atts.length) check(await supabase.from("attachments").insert(atts.map((a) => ({ ...a, entity_type: "expense", entity_id: exp.id, uploaded_by: s.userId }))));
    revalidatePath(`/supplier-invoices/${id}`);
    return { id: exp.id };
  });
}

export async function cancelSupplierInvoice(id: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("supplier_invoices.manage");
    if (!reason?.trim()) throw new Error("Please give a reason");
    const supabase = await createClient();
    const si = check(await supabase.from("supplier_invoices").select("amount_paid").eq("id", id).single());
    if (Number(si.amount_paid) > 0) throw new Error("Supplier invoice has payments and cannot be cancelled");
    check(await supabase.from("supplier_invoices").update({ payment_status: "cancelled", cancel_reason: reason }).eq("id", id));
    revalidatePath(`/supplier-invoices/${id}`);
    return undefined;
  });
}
