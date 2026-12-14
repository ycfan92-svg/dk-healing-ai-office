import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { buildClaimPdf } from "@/lib/pdf/loaders";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const { id } = await params;
  const res = await buildClaimPdf(await createClient(), id);
  if (!res) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(res.buf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${res.name}"`, "Cache-Control": "no-store" } });
}
