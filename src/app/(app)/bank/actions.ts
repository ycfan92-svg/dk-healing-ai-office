"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { check, run, type ActionResult } from "@/lib/action";
import { AccountInput, BankTxInput, firstError, TransferInput } from "@/lib/validation";

const done = () => { revalidatePath("/bank"); revalidatePath("/overview"); };

export async function createAccount(raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("bank.manage");
    const p = AccountInput.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const supabase = await createClient();
    check(await supabase.from("financial_accounts").insert(p.data));
    done();
    return undefined;
  });
}

export async function setAccountActive(id: string, active: boolean): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("bank.manage");
    const supabase = await createClient();
    check(await supabase.from("financial_accounts").update({ is_active: active }).eq("id", id));
    done();
    return undefined;
  });
}

export async function addTransaction(raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("bank.manage");
    const p = BankTxInput.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const supabase = await createClient();
    check(await supabase.from("bank_transactions").insert({ ...p.data, source: "manual" }));
    done();
    return undefined;
  });
}

/** Internal transfers are two linked lines flagged is_transfer — never income or expense. */
export async function createTransfer(raw: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("bank.manage");
    const p = TransferInput.safeParse(raw);
    if (!p.success) throw new Error(firstError(p.error));
    const v = p.data;
    const supabase = await createClient();
    check(await supabase.rpc("create_transfer", { p_from: v.from, p_to: v.to, p_date: v.date, p_amount: v.amount, p_to_amount: v.to_amount ?? v.amount, p_description: v.description ?? "Internal transfer", p_reference: v.reference ?? "" }));
    done();
    return undefined;
  });
}

export async function voidTransaction(id: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("bank.manage");
    if (!reason.trim()) throw new Error("Please give a reason");
    const supabase = await createClient();
    const tx = check(await supabase.from("bank_transactions").select("source, transfer_pair_id, is_void").eq("id", id).single());
    if (tx.is_void) throw new Error("Already void");
    if (!["manual", "import", "transfer"].includes(tx.source)) throw new Error("This line was created by another record (expense, invoice, claim…). Void that record instead.");
    if (tx.transfer_pair_id) check(await supabase.from("bank_transactions").update({ is_void: true, void_reason: reason }).eq("transfer_pair_id", tx.transfer_pair_id));
    else check(await supabase.from("bank_transactions").update({ is_void: true, void_reason: reason }).eq("id", id));
    done();
    return undefined;
  });
}

const ImportRow = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), description: z.string().trim().min(1).max(300), amount: z.number().finite().refine((n) => n !== 0), reference: z.string().max(200).optional() });

/** Imports parsed bank-statement lines. Lines already present (same date, amount, direction, reference/description) are skipped. */
export async function importTransactions(accountId: string, rows: unknown[]): Promise<ActionResult<{ inserted: number; skipped: number }>> {
  return run(async () => {
    await assertCapability("bank.manage");
    if (!z.string().uuid().safeParse(accountId).success) throw new Error("Choose an account");
    const parsed = z.array(ImportRow).max(2000).safeParse(rows);
    if (!parsed.success) throw new Error("Some lines could not be read: " + firstError(parsed.error));
    const supabase = await createClient();
    const dates = parsed.data.map((r) => r.date).sort();
    const { data: existing } = await supabase.from("bank_transactions").select("transaction_date, amount, direction, reference, description")
      .eq("account_id", accountId).eq("is_void", false).gte("transaction_date", dates[0]).lte("transaction_date", dates[dates.length - 1]).limit(10000);
    const key = (d: string, a: number, dir: string, r: string) => `${d}|${a.toFixed(2)}|${dir}|${r.toLowerCase()}`;
    const seen = new Set((existing ?? []).flatMap((e) => [key(e.transaction_date, Number(e.amount), e.direction, e.reference ?? ""), key(e.transaction_date, Number(e.amount), e.direction, e.description)]));
    const toInsert = [];
    let skipped = 0;
    for (const r of parsed.data) {
      const dir = r.amount > 0 ? "in" : "out";
      const k = key(r.date, Math.abs(r.amount), dir, r.reference || r.description);
      if (seen.has(k)) { skipped++; continue; }
      seen.add(k);
      toInsert.push({ account_id: accountId, transaction_date: r.date, description: r.description, direction: dir, amount: Math.abs(r.amount), reference: r.reference || null, source: "import" });
    }
    for (let i = 0; i < toInsert.length; i += 500) check(await supabase.from("bank_transactions").insert(toInsert.slice(i, i + 500)));
    await supabase.rpc("log_action", { p_action: "bank.import", p_entity_type: "financial_account", p_entity_id: accountId, p_summary: `Imported ${toInsert.length} line(s), skipped ${skipped} duplicate(s)` });
    done();
    return { inserted: toInsert.length, skipped };
  });
}
