import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { processScan } from "@/lib/scan";
import { can } from "@/lib/permissions";

export const maxDuration = 120;

const Body = z.object({ attachmentIds: z.array(z.string().uuid()).max(20).optional(), scanIds: z.array(z.string().uuid()).max(20).optional() });

/** Create scans for uploaded attachments (or re-run existing scans) and run OCR. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s || !can(s.role, "expenses.create")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const supabase = await createClient();
  const ids: string[] = [...(parsed.data.scanIds ?? [])];
  for (const attachmentId of parsed.data.attachmentIds ?? []) {
    const { data: att } = await supabase.from("attachments").select("id, uploaded_by").eq("id", attachmentId).single();
    if (!att || att.uploaded_by !== s.userId) continue;
    await supabase.from("attachments").update({ entity_type: "receipt_scan" }).eq("id", attachmentId);
    const { data: scan, error } = await supabase.from("receipt_scans").insert({ attachment_id: attachmentId, created_by: s.userId }).select("id").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await supabase.from("attachments").update({ entity_id: scan.id }).eq("id", attachmentId);
    ids.push(scan.id);
  }
  // Limited parallelism keeps us inside API rate limits and the function timeout
  const queue = [...ids];
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
    while (queue.length) await processScan(queue.shift()!);
  }));
  return NextResponse.json({ scanIds: ids });
}
