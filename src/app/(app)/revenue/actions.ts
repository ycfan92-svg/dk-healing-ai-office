"use server";
import { revalidatePath } from "next/cache";
import { assertCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { check, run, type ActionResult } from "@/lib/action";
import { firstError, IncomeInput } from "@/lib/validation";

export async function createIncome(raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("revenue.manage");
    const p = IncomeInput.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const v = { ...p.data, exchange_rate: p.data.currency === "MYR" ? 1 : p.data.exchange_rate };
    if (v.gateway_fee > v.amount) throw new Error("Gateway fee cannot exceed the amount");
    const supabase = await createClient();
    check(await supabase.from("income_records").insert({ ...v, source: "manual", created_by: s.userId }));
    revalidatePath("/revenue");
    revalidatePath("/overview");
    return undefined;
  });
}

/** Income is never deleted — a void keeps the record and reverses its effect (and its bank line). */
export async function voidIncome(id: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("revenue.manage");
    if (!reason.trim()) throw new Error("Please give a reason");
    const supabase = await createClient();
    const row = check(await supabase.from("income_records").select("invoice_payment_id, is_void, accounting_status").eq("id", id).single());
    if (row.is_void) throw new Error("Already void");
    if (row.invoice_payment_id) throw new Error("This income comes from an invoice payment — void the payment on the invoice instead");
    if (row.accounting_status === "booked") throw new Error("Booked by the accountant — ask the accountant before voiding");
    check(await supabase.from("income_records").update({ is_void: true, void_reason: reason.trim() }).eq("id", id));
    await supabase.rpc("log_action", { p_action: "income.void", p_entity_type: "income", p_entity_id: id, p_summary: reason.trim() });
    revalidatePath("/revenue");
    revalidatePath("/overview");
    return undefined;
  });
}
