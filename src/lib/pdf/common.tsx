import "server-only";
import path from "path";
import { Font, StyleSheet, Text, View, Image } from "@react-pdf/renderer";
import type { Database } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

let registered = false;
export function registerFonts() {
  if (registered) return;
  const dir = path.join(process.cwd(), "assets", "fonts");
  // Noto Sans SC covers Latin + Simplified Chinese so customer names in 中文 render correctly.
  Font.register({ family: "Noto", fonts: [{ src: path.join(dir, "NotoSansSC-Regular.otf") }, { src: path.join(dir, "NotoSansSC-Bold.otf"), fontWeight: 700 }] });
  Font.registerHyphenationCallback((w) => [w]);
  registered = true;
}

export type Company = Database["public"]["Tables"]["company_settings"]["Row"];

export async function loadCompanyAssets(company: Company) {
  const admin = createAdminClient();
  async function load(p: string | null) {
    if (!p) return null;
    const { data } = await admin.storage.from("company").download(p);
    if (!data) return null;
    const buf = Buffer.from(await data.arrayBuffer());
    const ext = p.split(".").pop()?.toLowerCase();
    if (ext === "svg") return null; // react-pdf cannot embed SVG via Image
    return { data: buf, format: ext === "png" ? ("png" as const) : ("jpg" as const) };
  }
  return { logo: await load(company.logo_path), qr: await load(company.payment_qr_path) };
}

export const s = StyleSheet.create({
  page: { fontFamily: "Noto", fontSize: 9, color: "#1f1f1f", paddingTop: 40, paddingBottom: 60, paddingHorizontal: 44, lineHeight: 1.4 },
  row: { flexDirection: "row" },
  between: { flexDirection: "row", justifyContent: "space-between" },
  h1: { fontSize: 18, fontWeight: 700, letterSpacing: 1 },
  muted: { color: "#6b6a66" },
  small: { fontSize: 8 },
  gold: { color: "#9c7b3c" },
  hr: { borderBottomWidth: 0.6, borderBottomColor: "#e2dccf", marginVertical: 10 },
  th: { fontSize: 7.5, fontWeight: 700, color: "#6b6a66", textTransform: "uppercase", paddingVertical: 5, borderBottomWidth: 0.8, borderBottomColor: "#1f1f1f" },
  td: { paddingVertical: 5, borderBottomWidth: 0.4, borderBottomColor: "#e2dccf" },
  right: { textAlign: "right" },
  footer: { position: "absolute", bottom: 26, left: 44, right: 44, fontSize: 7.5, color: "#6b6a66", textAlign: "center" },
  box: { borderWidth: 0.6, borderColor: "#e2dccf", borderRadius: 4, padding: 8 },
});

export function money(n: number | string | null | undefined, cur = "MYR") {
  return `${cur} ${new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n ?? 0))}`;
}
export function d(v: string | null | undefined) {
  if (!v) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(v.length === 10 ? v + "T00:00:00" : v));
}

export function CompanyHeader({ company, logo, title, ref, extra }: { company: Company; logo: { data: Buffer; format: "png" | "jpg" } | null; title: string; ref: string; extra?: React.ReactNode }) {
  const addr = [company.address_line1, company.address_line2, [company.postcode, company.city].filter(Boolean).join(" "), company.state, company.country].filter(Boolean).join(", ");
  return (
    <View style={s.between}>
      <View style={{ maxWidth: 300 }}>
        {logo ? <Image src={logo} style={{ width: 90, height: 40, objectFit: "contain", marginBottom: 6 }} /> : <Text style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{company.legal_name}</Text>}
        {logo && <Text style={{ fontWeight: 700 }}>{company.legal_name}</Text>}
        {company.registration_number && <Text style={s.muted}>Reg. No. {company.registration_number}{company.old_registration_number ? ` (${company.old_registration_number})` : ""}</Text>}
        {company.tin && <Text style={s.muted}>TIN {company.tin}{company.sst_registered && company.sst_number ? `  ·  SST ${company.sst_number}` : ""}</Text>}
        {addr && <Text style={s.muted}>{addr}</Text>}
        {(company.phone || company.email) && <Text style={s.muted}>{[company.phone, company.email, company.website].filter(Boolean).join("  ·  ")}</Text>}
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={[s.h1, s.gold]}>{title}</Text>
        <Text style={{ fontSize: 10, fontWeight: 700, marginTop: 2 }}>{ref}</Text>
        {extra}
      </View>
    </View>
  );
}
