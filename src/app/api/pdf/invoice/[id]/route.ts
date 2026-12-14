import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { buildInvoicePdf } from "@/lib/pdf/loaders";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const { id } = await params;
  const res = await buildInvoicePdf(await createClient(), id);
  if (!res) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const dl = new URL(req.url).searchParams.get("download") === "1";
  return new NextResponse(new Uint8Array(res.buf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${dl ? "attachment" : "inline"}; filename="${res.name}"`, "Cache-Control": "no-store" } });
}
