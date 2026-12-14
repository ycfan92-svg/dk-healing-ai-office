import "server-only";
import { createClient } from "@/lib/supabase/server";
import { downloadObject } from "@/lib/files";
import { extractReceipt, ocrConfigured, postValidate } from "@/lib/ocr";

/** Run OCR for one scan row (RLS: the caller must own it or be Finance). */
export async function processScan(scanId: string) {
  const supabase = await createClient();
  const { data: scan } = await supabase.from("receipt_scans").select("*, attachments(*)").eq("id", scanId).single();
  if (!scan || !scan.attachments) throw new Error("Scan not found");
  const att = scan.attachments;
  if (!ocrConfigured()) {
    await supabase.from("receipt_scans").update({ status: "needs_review", error: "AI OCR not configured — enter details manually", processed_at: new Date().toISOString() }).eq("id", scanId);
    return;
  }
  await supabase.from("receipt_scans").update({ status: "processing" }).eq("id", scanId);
  try {
    const path = att.processed_path ?? att.storage_path;
    const mime = att.processed_path ? "image/jpeg" : att.mime_type;
    if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(mime)) {
      throw new Error(`Cannot read ${mime} files automatically. Please upload a JPG, PNG or PDF.`);
    }
    const data = await downloadObject(att.bucket, path);
    const { data: cats } = await supabase.from("expense_categories").select("id, name").eq("is_active", true);
    const { model, extraction } = await extractReceipt({ data, mime }, (cats ?? []).map((c) => c.name));
    const { extraction: x, uncertain } = postValidate(extraction);
    const suggested = (cats ?? []).find((c) => c.name === x.suggested_category)?.id ?? null;
    const { data: dups } = await supabase.rpc("find_duplicate_expenses", {
      p_sha256: att.sha256 ?? "", p_vendor: x.merchant_name ?? "", p_date: x.transaction_date ?? "1900-01-01", p_amount: x.total_amount ?? -1,
      p_currency: x.currency ?? "MYR", p_receipt_number: x.receipt_number ?? "", p_invoice_number: x.invoice_number ?? "",
    });
    await supabase.from("receipt_scans").update({
      status: "needs_review", model, raw_result: extraction, extracted: x, uncertain_fields: uncertain, suggested_category_id: suggested,
      duplicate_candidates: dups ?? [], error: x.document_type === "not_a_receipt" ? "This does not look like a receipt or invoice." : null,
      processed_at: new Date().toISOString(),
    }).eq("id", scanId);
  } catch (e) {
    await supabase.from("receipt_scans").update({ status: "failed", error: (e as Error).message.slice(0, 500), processed_at: new Date().toISOString() }).eq("id", scanId);
  }
}
