import "server-only";
import { createHash, randomUUID } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const ALLOWED_MIME = [
  "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf", "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel", "application/xml", "text/xml",
];
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type AttachmentKind = "receipt" | "invoice" | "payment_proof" | "supporting" | "bank_statement" | "claim_form" | "einvoice" | "other";
export type EntityType = "expense" | "claim" | "sales_invoice" | "supplier_invoice" | "receipt_scan" | "bank_transaction" | "income";

export function safeFileName(name: string) {
  const cleaned = name.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-80);
  return cleaned || "file";
}

/** Signed upload URL into the private attachments bucket, scoped to the user's own folder. */
export async function createUploadTarget(userId: string, fileName: string, mime: string, size: number) {
  if (!ALLOWED_MIME.includes(mime)) throw new Error(`File type ${mime} is not allowed`);
  if (size > MAX_UPLOAD_BYTES) throw new Error("File is larger than 25 MB");
  const now = new Date();
  const path = `${userId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}-${safeFileName(fileName)}`;
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from("attachments").createSignedUploadUrl(path);
  if (error) throw new Error(error.message);
  return { path, token: data.token };
}

export async function sha256OfObject(bucket: string, path: string): Promise<{ sha256: string; size: number }> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(bucket).download(path);
  if (error || !data) throw new Error("Uploaded file not found");
  const buf = Buffer.from(await data.arrayBuffer());
  return { sha256: createHash("sha256").update(buf).digest("hex"), size: buf.length };
}

export async function registerAttachment(input: {
  userId: string;
  path: string;
  processedPath?: string | null;
  fileName: string;
  mime: string;
  kind: AttachmentKind;
  entityType?: EntityType | null;
  entityId?: string | null;
  replacesId?: string | null;
}) {
  if (!input.path.startsWith(`${input.userId}/`)) throw new Error("Invalid upload path");
  if (input.processedPath && !input.processedPath.startsWith(`${input.userId}/`)) throw new Error("Invalid upload path");
  const { sha256, size } = await sha256OfObject("attachments", input.path);
  const supabase = await createClient();
  let version = 1;
  if (input.replacesId) {
    const { data: prev } = await supabase.from("attachments").select("id, version, entity_type, entity_id").eq("id", input.replacesId).single();
    if (!prev) throw new Error("Original file not found");
    version = prev.version + 1;
    input.entityType = (prev.entity_type as EntityType) ?? input.entityType;
    input.entityId = prev.entity_id ?? input.entityId;
  }
  const { data, error } = await supabase
    .from("attachments")
    .insert({
      storage_path: input.path,
      processed_path: input.processedPath ?? null,
      file_name: input.fileName.slice(0, 200),
      mime_type: input.mime,
      size_bytes: size,
      sha256,
      kind: input.kind,
      entity_type: input.entityType ?? null,
      entity_id: input.entityId ?? null,
      version,
      replaces_id: input.replacesId ?? null,
      uploaded_by: input.userId,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  if (input.replacesId) await supabase.from("attachments").update({ is_current: false }).eq("id", input.replacesId);
  return data;
}

/** Signed download URL for an attachment the current user can see (RLS-checked). */
export async function signedAttachmentUrl(id: string, opts?: { download?: boolean; processed?: boolean; expiresIn?: number }) {
  const supabase = await createClient();
  const { data: att } = await supabase.from("attachments").select("*").eq("id", id).single();
  if (!att) return null;
  const admin = createAdminClient();
  const path = opts?.processed && att.processed_path ? att.processed_path : att.storage_path;
  const { data, error } = await admin.storage.from(att.bucket).createSignedUrl(path, opts?.expiresIn ?? 300, opts?.download ? { download: att.file_name } : undefined);
  if (error) return null;
  return { url: data.signedUrl, attachment: att };
}

export async function downloadObject(bucket: string, path: string): Promise<Buffer> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(bucket).download(path);
  if (error || !data) throw new Error(`Could not read ${path}`);
  return Buffer.from(await data.arrayBuffer());
}
