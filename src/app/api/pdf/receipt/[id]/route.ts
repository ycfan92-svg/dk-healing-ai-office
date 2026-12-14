import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadCompanyAssets } from "@/lib/pdf/common";
import { renderReceiptPdf } from "@/lib/pdf/documents";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const { id } = await params;
  const supabase = await createClient();
  const { data: pay } = await supabase.from("invoice_payments").select("*").eq("id", id).single();
  if (!pay) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [{ data: inv }, { data: company }] = await Promise.all([
    supabase.from("sales_invoices").select("*").eq("id", pay.invoice_id).single(),
    supabase.from("company_settings").select("*").eq("id", 1).single(),
  ]);
  const { logo } = await loadCompanyAssets(company!);
  const buf = await renderReceiptPdf({ company: company!, inv: inv!, pay, logo });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${pay.receipt_no}.pdf"` } });
}
