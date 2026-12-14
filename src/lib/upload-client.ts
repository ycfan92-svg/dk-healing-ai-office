"use client";
import { createClient } from "@/lib/supabase/client";
import { compressPhoto } from "@/lib/image-enhance";

export type UploadOptions = {
  kind: "receipt" | "invoice" | "payment_proof" | "supporting" | "bank_statement" | "claim_form" | "einvoice" | "other";
  entityType?: "expense" | "claim" | "sales_invoice" | "supplier_invoice" | "receipt_scan" | "bank_transaction" | "income";
  entityId?: string;
  replacesId?: string;
  processed?: File | null;
};

async function putFile(file: File): Promise<string> {
  const res = await fetch("/api/files/upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: file.name, mime: file.type || "application/octet-stream", size: file.size }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Upload failed");
  const { error } = await createClient().storage.from("attachments").uploadToSignedUrl(body.path, body.token, file, { contentType: file.type });
  if (error) throw new Error(error.message);
  return body.path as string;
}

/** Uploads the original (and optional enhanced copy) directly to private storage, then registers it. */
export async function uploadAttachment(input: File, opts: UploadOptions) {
  const file = await compressPhoto(input);
  const path = await putFile(file);
  const processedPath = opts.processed ? await putFile(opts.processed) : null;
  const res = await fetch("/api/files/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path, processedPath, fileName: file.name, mime: file.type, kind: opts.kind,
      entityType: opts.entityType ?? null, entityId: opts.entityId ?? null, replacesId: opts.replacesId ?? null,
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Upload failed");
  return body as { id: string; sha256: string; file_name: string };
}
