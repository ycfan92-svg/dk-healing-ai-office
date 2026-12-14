import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildInvoicePdf } from "@/lib/pdf/loaders";

// Public invoice PDF for the customer holding the invoice's unguessable public token.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = createAdminClient();
  const { data: inv } = await db.from("sales_invoices").select("id, status").eq("public_token", token).single();
  if (!inv || inv.status === "draft" || inv.status === "cancelled") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const pdf = await buildInvoicePdf(db, inv.id);
  if (!pdf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(pdf.buf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${pdf.name}"`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
