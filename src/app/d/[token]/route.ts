import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/exports/package";

// Public secure download link. The raw token is never stored — only its SHA-256 hash.
// Links expire, can be revoked, and have a maximum download count.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const fail = (msg: string, status = 410) =>
    new NextResponse(`<!doctype html><meta name="viewport" content="width=device-width"><body style="font-family:system-ui;background:#faf8f3;color:#1f1f1f;display:grid;place-items:center;min-height:90vh"><div style="text-align:center"><p style="letter-spacing:.12em;color:#9c7b3c;font-size:12px;font-weight:600">DK HEALING</p><h1 style="font-size:18px">${msg}</h1><p style="color:#6b6a66;font-size:13px">Please ask DK Healing for a new link.</p></div>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return fail("This link is not valid", 404);
  const db = createAdminClient();
  const { data: link } = await db.from("secure_links").select("*").eq("token_hash", hashToken(token)).single();
  if (!link) return fail("This link is not valid", 404);
  if (link.revoked_at) return fail("This link has been revoked");
  if (new Date(link.expires_at) < new Date()) return fail("This link has expired");
  if (link.download_count >= link.max_downloads) return fail("This link has reached its download limit");
  // optimistic increment guarded by the previous count, so concurrent requests cannot exceed the limit
  const { data: upd } = await db.from("secure_links").update({ download_count: link.download_count + 1, last_downloaded_at: new Date().toISOString() })
    .eq("id", link.id).eq("download_count", link.download_count).select("id");
  if (!upd?.length) return fail("Please try again", 409);
  const { data, error } = await db.storage.from(link.bucket).createSignedUrl(link.file_path, 60, { download: link.file_name });
  if (error || !data) return fail("The file is no longer available", 404);
  await db.from("audit_logs").insert({ action: "secure_link.download", entity_type: "accountant_submission", entity_id: link.submission_id, summary: `Secure link download ${link.download_count + 1}/${link.max_downloads}` });
  return NextResponse.redirect(data.signedUrl, 303);
}
