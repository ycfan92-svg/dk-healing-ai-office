"use server";
import { revalidatePath } from "next/cache";
import { assertCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { check, run, type ActionResult } from "@/lib/action";
import { createExpense, type Duplicate } from "../expenses/actions";

export async function confirmScan(scanId: string, payload: unknown): Promise<ActionResult<{ id: string; duplicates?: Duplicate[] }>> {
  const supabase = await createClient();
  const { data: scan } = await supabase.from("receipt_scans").select("id, attachment_id, status").eq("id", scanId).single();
  if (!scan) return { ok: false, error: "Scan not found" };
  if (scan.status === "confirmed") return { ok: false, error: "This receipt has already been confirmed" };
  const res = await createExpense({ ...(payload as object), ai_extracted: true }, [scan.attachment_id]);
  if (res.ok && res.data?.id && !res.data.duplicates?.length) {
    await supabase.from("receipt_scans").update({ status: "confirmed", expense_id: res.data.id, confirmed_at: new Date().toISOString() }).eq("id", scanId);
    revalidatePath("/scanner");
  }
  return res;
}

export async function discardScan(scanId: string): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("expenses.create");
    const supabase = await createClient();
    check(await supabase.from("receipt_scans").update({ status: "discarded" }).eq("id", scanId).neq("status", "confirmed"));
    revalidatePath("/scanner");
    return undefined;
  });
}
