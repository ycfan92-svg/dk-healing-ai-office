import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Download a generated package file. Visibility of the submission is checked with RLS
// (finance, or an accountant recipient of a sent package) before a short-lived signed URL is issued.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  if (!can(s.role, "accountant.portal")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id, file } = await params;
  if (file !== "excel" && file !== "zip") return NextResponse.json({ error: "Unknown file" }, { status: 404 });
  const supabase = await createClient();
  const { data: sub } = await supabase.from("accountant_submissions").select("id, ref_no, excel_path, zip_path").eq("id", id).single();
  if (!sub) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const path = file === "excel" ? sub.excel_path : sub.zip_path;
  if (!path) return NextResponse.json({ error: "Package has not been generated" }, { status: 404 });
  const name = file === "excel" ? `${sub.ref_no}_Financial_Report.xlsx` : path.split("/").pop()!;
  const { data, error } = await createAdminClient().storage.from("exports").createSignedUrl(path, 120, { download: name });
  if (error || !data) return NextResponse.json({ error: "Could not create download link" }, { status: 500 });
  await supabase.rpc("log_action", { p_action: "accountant.download", p_entity_type: "accountant_submission", p_entity_id: id, p_summary: `Downloaded ${file}` });
  return NextResponse.redirect(data.signedUrl, 303);
}
