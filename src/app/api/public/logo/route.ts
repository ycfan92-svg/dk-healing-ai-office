import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// The company logo is public brand material (it is printed on every invoice), so it is served without sign-in.
export async function GET() {
  const db = createAdminClient();
  const { data: c } = await db.from("company_settings").select("logo_path").eq("id", 1).single();
  if (!c?.logo_path) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
  const { data } = await db.storage.from("company").download(c.logo_path);
  if (!data) return new NextResponse(null, { status: 404 });
  const type = c.logo_path.endsWith(".png") ? "image/png" : c.logo_path.endsWith(".webp") ? "image/webp" : "image/jpeg";
  return new NextResponse(new Uint8Array(await data.arrayBuffer()), { headers: { "Content-Type": type, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" } });
}
