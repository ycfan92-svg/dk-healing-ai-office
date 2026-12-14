import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { can, isFinance } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { resolvePeriod } from "@/lib/periods";
import { buildReportWorkbook, REPORTS, type ReportKey } from "@/lib/exports/workbooks";

// Exports run with the signed-in user's database client, so RLS limits every row to what that user may see.
export async function GET(req: NextRequest, { params }: { params: Promise<{ report: string }> }) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const { report } = await params;
  if (!(report in REPORTS)) return NextResponse.json({ error: "Unknown report" }, { status: 404 });
  const key = report as ReportKey;
  const selfService = key === "expenses" || key === "claims";
  if (!selfService && !can(s.role, "reports.export") && !(key.endsWith("invoices") && can(s.role, "invoices.view") && s.role !== "customer_service")) {
    return NextResponse.json({ error: "You do not have permission to export this report" }, { status: 403 });
  }
  if (s.role === "customer_service") return NextResponse.json({ error: "Not available for your role" }, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  let from = sp.from, to = sp.to;
  if (sp.period || key === "pnl") ({ from, to } = resolvePeriod(sp.period ?? (from && to ? "custom" : "this_month"), sp.from, sp.to));
  const supabase = await createClient();
  const { data: company } = await supabase.from("company_settings").select("legal_name, trading_name").eq("id", 1).single();
  try {
    const buf = await buildReportWorkbook(supabase, key, { from, to, sp, redactCustomers: !isFinance(s.role) }, {
      company: company?.trading_name || company?.legal_name || "DK Healing", from, to, generatedBy: s.profile.full_name || s.email,
    });
    await supabase.rpc("log_action", { p_action: "export", p_entity_type: "report", p_entity_id: key, p_summary: `Exported ${REPORTS[key]}`, p_metadata: { from, to } });
    const name = `DK_Healing_${key}_${from ?? "all"}${to ? `_${to}` : ""}.xlsx`;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed" }, { status: 500 });
  }
}
