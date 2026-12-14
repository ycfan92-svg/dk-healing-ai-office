"use server";
import { revalidatePath } from "next/cache";
import { assertCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { check, run, type ActionResult } from "@/lib/action";
import { firstError, PaymentInput, SalesInvoiceInput } from "@/lib/validation";
import { buildInvoicePdf } from "@/lib/pdf/loaders";
import { emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { formatMoney } from "@/lib/money";

function itemsRows(invoiceId: string, items: SalesInvoiceInput["items"], buId: string | null) {
  return items.map((it, i) => ({ invoice_id: invoiceId, position: i, description: it.description, quantity: it.quantity, unit_price: it.unit_price, discount: it.discount, tax_rate: it.tax_rate, business_unit_id: buId }));
}

export async function saveInvoice(id: string | null, raw: unknown, issue: boolean): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const s = await assertCapability("invoices.manage");
    const p = SalesInvoiceInput.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const v = p.data;
    const supabase = await createClient();
    let customerId = v.customer_id;
    if (!customerId) {
      // create a customer record so invoice history is tracked per customer
      const c = check(await supabase.from("customers").insert({ full_name: v.customer_name, email: v.customer_email, phone: v.customer_phone, billing_address: v.billing_address, tin: v.customer_tin }).select("id").single());
      customerId = c.id;
    }
    const header = {
      customer_id: customerId, customer_name: v.customer_name, customer_email: v.customer_email, customer_phone: v.customer_phone, billing_address: v.billing_address,
      customer_tin: v.customer_tin, business_unit_id: v.business_unit_id, invoice_date: v.invoice_date, due_date: v.due_date, currency: v.currency,
      exchange_rate: v.currency === "MYR" ? 1 : v.exchange_rate, payment_terms: v.payment_terms, payment_method: v.payment_method, notes: v.notes,
    };
    let invoiceId = id;
    if (!invoiceId) {
      invoiceId = check(await supabase.from("sales_invoices").insert({ ...header, created_by: s.userId }).select("id").single()).id;
    } else {
      const cur = check(await supabase.from("sales_invoices").select("status").eq("id", invoiceId).single());
      if (cur.status !== "draft") throw new Error("Only draft invoices can be edited");
      check(await supabase.from("sales_invoices").update(header).eq("id", invoiceId));
      check(await supabase.from("sales_invoice_items").delete().eq("invoice_id", invoiceId));
    }
    check(await supabase.from("sales_invoice_items").insert(itemsRows(invoiceId, v.items, v.business_unit_id ?? null)));
    if (issue) check(await supabase.rpc("issue_sales_invoice", { p_invoice: invoiceId }));
    revalidatePath("/sales-invoices");
    return { id: invoiceId };
  });
}

export async function issueInvoice(id: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("invoices.manage");
    const supabase = await createClient();
    check(await supabase.rpc("issue_sales_invoice", { p_invoice: id }));
    revalidatePath(`/sales-invoices/${id}`);
    return undefined;
  });
}

export async function recordInvoicePayment(id: string, kind: "payment" | "refund", raw: unknown): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("invoices.manage");
    const p = PaymentInput.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const v = p.data;
    const supabase = await createClient();
    check(await supabase.from("invoice_payments").insert({
      invoice_id: id, kind, payment_date: v.payment_date, amount: v.amount, method: v.method, reference: v.reference,
      deposit_account_id: v.account_id, gateway_fee: v.gateway_fee, notes: v.notes, created_by: s.userId,
    }));
    revalidatePath(`/sales-invoices/${id}`);
    revalidatePath("/overview");
    return undefined;
  });
}

export async function voidInvoicePayment(paymentId: string, invoiceId: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("invoices.manage");
    if (!reason?.trim()) throw new Error("Please give a reason");
    const supabase = await createClient();
    check(await supabase.from("invoice_payments").update({ is_void: true, void_reason: reason }).eq("id", paymentId));
    revalidatePath(`/sales-invoices/${invoiceId}`);
    return undefined;
  });
}

export async function cancelInvoice(id: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("invoices.manage");
    const supabase = await createClient();
    check(await supabase.rpc("cancel_sales_invoice", { p_invoice: id, p_reason: reason }));
    revalidatePath(`/sales-invoices/${id}`);
    return undefined;
  });
}

export async function emailInvoice(id: string, to: string, message: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("invoices.manage");
    const supabase = await createClient();
    const inv = check(await supabase.from("sales_invoices").select("ref_no, customer_name, total, currency, due_date, public_token, status, amount_paid, amount_refunded").eq("id", id).single());
    if (inv.status === "draft") throw new Error("Issue the invoice before emailing it");
    const recipients = to.split(/[,;\s]+/).filter(Boolean);
    if (!recipients.length || recipients.some((r) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r))) throw new Error("Enter valid email address(es)");
    const pdf = await buildInvoicePdf(supabase, id);
    const link = `${env.appUrl}/pay/${inv.public_token}`;
    const balance = Number(inv.total) - Number(inv.amount_paid) + Number(inv.amount_refunded);
    await sendEmail({
      to: recipients, subject: `Invoice ${inv.ref_no} from DK Healing`, template: "sales_invoice", entityType: "sales_invoice", entityId: id,
      attachments: pdf ? [{ filename: pdf.name, content: pdf.buf }] : undefined,
      html: emailLayout(`Invoice ${inv.ref_no}`, `<p>Dear ${escapeHtml(inv.customer_name)},</p>${message ? `<p>${escapeHtml(message)}</p>` : ""}
        <p>Please find attached invoice <b>${inv.ref_no}</b>. Amount due: <b>${formatMoney(balance, inv.currency)}</b>, due ${inv.due_date}.</p>
        <p><a href="${link}" style="display:inline-block;background:#1f1f1f;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">View invoice &amp; payment details</a></p>`),
    });
    await supabase.rpc("log_action", { p_action: "invoice.email", p_entity_type: "sales_invoice", p_entity_id: id, p_summary: `Emailed to ${recipients.join(", ")}` });
    return undefined;
  });
}
