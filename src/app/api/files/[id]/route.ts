import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { signedAttachmentUrl } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";

// GET /api/files/:id?download=1&processed=1 → short-lived signed URL redirect (after RLS check)
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const { id } = await params;
  const url = new URL(req.url);
  const download = url.searchParams.get("download") === "1";
  const res = await signedAttachmentUrl(id, { download, processed: url.searchParams.get("processed") === "1" });
  if (!res) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (download) {
    const supabase = await createClient();
    await supabase.rpc("log_action", { p_action: "file.download", p_entity_type: "attachment", p_entity_id: id, p_summary: res.attachment.file_name });
  }
  return NextResponse.redirect(res.url, { headers: { "Cache-Control": "no-store" } });
}
