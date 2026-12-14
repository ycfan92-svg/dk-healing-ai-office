"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCapability, assertSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { check, run, type ActionResult } from "@/lib/action";
import { isFinance } from "@/lib/permissions";
import type { ClaimStatus } from "@/lib/claims";

const CreateClaim = z.object({
  claimant_id: z.string().uuid().optional(),
  expense_ids: z.array(z.string().uuid()).min(1, "Select at least one expense"),
  remarks: z.string().max(2000).optional(),
  bank_name: z.string().max(100).optional(),
  bank_account_name: z.string().max(200).optional(),
  bank_account_number: z.string().max(50).optional(),
  submit: z.boolean().optional(),
});

export async function createClaim(raw: z.input<typeof CreateClaim>): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const s = await assertCapability("claims.create");
    const v = CreateClaim.parse(raw);
    const claimant = isFinance(s.role) && v.claimant_id ? v.claimant_id : s.userId;
    const supabase = await createClient();
    const claim = check(await supabase.from("claims").insert({
      claimant_id: claimant, created_by: s.userId, remarks: v.remarks || null,
      bank_name: v.bank_name || null, bank_account_name: v.bank_account_name || null, bank_account_number: v.bank_account_number || null,
    }).select("id").single());
    check(await supabase.rpc("claim_set_expenses_wf", { p_claim: claim.id, p_expense_ids: v.expense_ids }));
    if (v.submit) check(await supabase.rpc("claim_transition_wf", { p_claim: claim.id, p_to: "pending_approval" }));
    // Save bank details on the profile for next time (own profile only)
    if (claimant === s.userId && v.bank_account_number) {
      await supabase.from("profiles").update({ bank_name: v.bank_name, bank_account_name: v.bank_account_name, bank_account_number: v.bank_account_number }).eq("id", s.userId);
    }
    revalidatePath("/claims");
    return { id: claim.id };
  });
}

export async function setClaimExpenses(claimId: string, expenseIds: string[]): Promise<ActionResult> {
  return run(async () => {
    await assertSession();
    const supabase = await createClient();
    check(await supabase.rpc("claim_set_expenses_wf", { p_claim: claimId, p_expense_ids: expenseIds }));
    revalidatePath(`/claims/${claimId}`);
    return undefined;
  });
}

const Details = z.object({ remarks: z.string().max(2000).optional(), bank_name: z.string().max(100).optional(), bank_account_name: z.string().max(200).optional(), bank_account_number: z.string().max(50).optional() });
export async function updateClaimDetails(claimId: string, raw: z.input<typeof Details>): Promise<ActionResult> {
  return run(async () => {
    await assertSession();
    const v = Details.parse(raw);
    const supabase = await createClient();
    const { data, error } = await supabase.from("claims").update({ remarks: v.remarks ?? null, bank_name: v.bank_name ?? null, bank_account_name: v.bank_account_name ?? null, bank_account_number: v.bank_account_number ?? null }).eq("id", claimId).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("This claim can no longer be edited");
    revalidatePath(`/claims/${claimId}`);
    return undefined;
  });
}

export async function transitionClaim(claimId: string, to: ClaimStatus, values: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    await assertSession();
    const supabase = await createClient();
    check(await supabase.rpc("claim_transition_wf", {
      p_claim: claimId, p_to: to, p_note: values.note || undefined, p_payment_reference: values.payment_reference || undefined,
      p_reimbursed_at: values.reimbursed_at || undefined, p_payment_account: values.account_id || undefined,
    }));
    revalidatePath(`/claims/${claimId}`);
    revalidatePath("/claims");
    revalidatePath("/overview");
    return undefined;
  });
}
