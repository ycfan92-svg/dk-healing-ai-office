"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCapability, assertSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { check, run, type ActionResult } from "@/lib/action";

const Review = z.object({
  entityType: z.enum(["expense", "claim", "sales_invoice", "supplier_invoice", "income"]),
  entityId: z.string().uuid(),
  status: z.enum(["not_sent", "pending_review", "reviewed", "query", "missing_documents", "booked"]),
  code: z.string().max(50).optional().nullable(),
  remarks: z.string().max(2000).optional().nullable(),
  categoryId: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  advanceTreatment: z.string().max(500).optional().nullable(),
});

const PATHS: Record<string, string> = { expense: "/expenses", claim: "/claims", sales_invoice: "/sales-invoices", supplier_invoice: "/supplier-invoices", income: "/revenue" };

export async function reviewRecord(raw: z.input<typeof Review>): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("accountant.review");
    const v = Review.parse(raw);
    const supabase = await createClient();
    check(await supabase.rpc("accountant_review_wf", {
      p_entity_type: v.entityType, p_entity_id: v.entityId, p_accounting_status: v.status,
      p_accounting_code: v.code || undefined, p_remarks: v.remarks || undefined, p_category_id: v.categoryId || undefined, p_advance_treatment: v.advanceTreatment || undefined,
    }));
    revalidatePath(`${PATHS[v.entityType]}/${v.entityId}`);
    revalidatePath("/accountant");
    return undefined;
  });
}

const RequestInput = z.object({
  entityType: z.enum(["expense", "claim", "sales_invoice", "supplier_invoice", "income", "bank_transaction", "general"]),
  entityId: z.string().uuid().optional().nullable(),
  entityRef: z.string().max(50).optional().nullable(),
  submissionId: z.string().uuid().optional().nullable(),
  requestType: z.enum(["missing_document", "clarification", "correction"]).default("missing_document"),
  message: z.string().trim().min(3, "Please describe what is needed").max(2000),
});

export async function createAccountantRequest(raw: z.input<typeof RequestInput>): Promise<ActionResult> {
  return run(async () => {
    const s = await assertCapability("accountant.review");
    const v = RequestInput.parse(raw);
    const supabase = await createClient();
    check(await supabase.from("accountant_requests").insert({
      entity_type: v.entityType, entity_id: v.entityId ?? null, entity_ref: v.entityRef ?? null, submission_id: v.submissionId ?? null,
      request_type: v.requestType, message: v.message, requested_by: s.userId,
    }));
    if (v.requestType === "missing_document" && v.entityId && ["expense", "claim", "sales_invoice", "supplier_invoice", "income"].includes(v.entityType)) {
      const { data: cur } = await supabase.from(v.entityType === "income" ? "income_records" : v.entityType === "expense" ? "expenses" : v.entityType === "claim" ? "claims" : v.entityType === "sales_invoice" ? "sales_invoices" : "supplier_invoices")
        .select("accounting_status").eq("id", v.entityId).single();
      if (cur?.accounting_status !== "booked") {
        check(await supabase.rpc("accountant_review_wf", { p_entity_type: v.entityType, p_entity_id: v.entityId, p_accounting_status: "missing_documents", p_remarks: v.message }));
      }
    }
    if (v.entityType === "claim" && v.entityId && v.requestType === "missing_document") {
      // best effort: also flag the claim workflow if it is at a stage that allows it
      await supabase.rpc("claim_transition_wf", { p_claim: v.entityId, p_to: "missing_documents", p_note: v.message });
    }
    revalidatePath("/accountant");
    if (v.entityId) revalidatePath(`${PATHS[v.entityType] ?? ""}/${v.entityId}`);
    return undefined;
  });
}

export async function respondRequest(id: string, response: string, resolve: boolean): Promise<ActionResult> {
  return run(async () => {
    const s = await assertSession();
    const supabase = await createClient();
    const patch = resolve
      ? { status: "resolved", resolved_at: new Date().toISOString(), response: response || undefined }
      : { status: "responded", response, responded_by: s.userId, responded_at: new Date().toISOString() };
    if (!resolve && !response.trim()) throw new Error("Please write a response");
    const { data, error } = await supabase.from("accountant_requests").update(patch).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Not authorised");
    revalidatePath("/accountant");
    return undefined;
  });
}

export async function updateSubmissionStatus(id: string, status: "acknowledged" | "in_progress" | "completed"): Promise<ActionResult> {
  return run(async () => {
    await assertCapability("accountant.portal");
    const supabase = await createClient();
    check(await supabase.rpc("accountant_update_submission", { p_submission: id, p_status: status }));
    revalidatePath(`/accountant/submissions/${id}`);
    revalidatePath("/accountant");
    return undefined;
  });
}
