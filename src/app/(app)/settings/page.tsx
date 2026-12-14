import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { can } from "@/lib/permissions";
import { getRefData } from "@/lib/data";
import { cn, formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { MfaEnroll } from "@/components/mfa-enroll";
import { CompanyForm, ProfileForm, AssetUpload, CategoryButton, UnitButton, RateButton, PasswordForm } from "./settings-forms";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession();
  const { t } = await getT();
  const sp = await searchParams;
  const admin = can(s.role, "settings.manage");
  const tabs = ["profile", "security", ...(admin ? ["company", "categories", "units", "rates"] : [])];
  const tab = tabs.includes(sp.tab ?? "") ? sp.tab! : "profile";
  const supabase = await createClient();
  const p = s.profile;

  let body: React.ReactNode = null;
  if (tab === "profile") {
    body = (
      <Card><CardHeader title={t("settings.profile")} description={t("settings.profile_desc")} /><CardBody>
        <ProfileForm initial={{ full_name: p.full_name, phone: p.phone ?? "", department: p.department ?? "", position: p.position ?? "", bank_name: p.bank_name ?? "", bank_account_name: p.bank_account_name ?? "", bank_account_number: p.bank_account_number ?? "" }} />
      </CardBody></Card>
    );
  } else if (tab === "security") {
    body = (
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title={t("settings.2fa")} description={t("settings.2fa_desc")} /><CardBody><MfaEnroll /></CardBody></Card>
        <Card><CardHeader title={t("settings.password")} /><CardBody><PasswordForm /></CardBody></Card>
      </div>
    );
  } else if (tab === "company") {
    const { data: c } = await supabase.from("company_settings").select("*").eq("id", 1).single();
    const init = Object.fromEntries(Object.entries(c ?? {}).map(([k, v]) => [k, typeof v === "boolean" ? (v ? "yes" : "no") : v == null ? "" : String(v)]));
    body = (
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <AssetUpload kind="logo" current={c?.logo_path ?? null} />
          <AssetUpload kind="qr" current={c?.payment_qr_path ?? null} />
        </div>
        <Card><CardHeader title={t("settings.company")} description={t("settings.company_desc")} /><CardBody><CompanyForm initial={init} /></CardBody></Card>
      </div>
    );
  } else if (tab === "categories" || tab === "units") {
    const ref = await getRefData();
    const rows = tab === "categories" ? ref.categories : ref.businessUnits.map((u) => ({ ...u, account_code: null as string | null, sort_order: 0 }));
    body = (
      <Card>
        <CardHeader title={tab === "categories" ? t("settings.categories") : t("settings.units")} action={tab === "categories" ? <CategoryButton label={t("common.add")} /> : <UnitButton label={t("common.add")} />} />
        <Table>
          <thead><tr><Th>{t("common.name")}</Th><Th>中文</Th>{tab === "categories" && <Th className="hidden md:table-cell">{t("acc.accounting_code")}</Th>}<Th>{t("common.status")}</Th><Th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.is_active ? "" : "opacity-50"}>
                <Td>{r.name}</Td><Td>{r.name_zh}</Td>{tab === "categories" && <Td className="hidden font-mono text-xs md:table-cell">{r.account_code}</Td>}
                <Td>{r.is_active ? <Badge tone="success">{t("users.active")}</Badge> : <Badge>{t("cust.inactive")}</Badge>}</Td>
                <Td align="right">{tab === "categories"
                  ? <CategoryButton id={r.id} label={t("common.edit")} initial={{ name: r.name, name_zh: r.name_zh ?? "", account_code: r.account_code ?? "", is_active: r.is_active ? "yes" : "no", sort_order: String(r.sort_order) }} />
                  : <UnitButton id={r.id} label={t("common.edit")} initial={{ name: r.name, name_zh: r.name_zh ?? "", is_active: r.is_active ? "yes" : "no" }} />}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    );
  } else if (tab === "rates") {
    const [{ data: rates }, ref] = await Promise.all([supabase.from("exchange_rates").select("*").order("effective_date", { ascending: false }).limit(200), getRefData()]);
    body = (
      <Card>
        <CardHeader title={t("settings.rates")} description={t("settings.rates_desc")} action={<RateButton currencies={ref.currencies.filter((c) => c.code !== "MYR").map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))} />} />
        <Table>
          <thead><tr><Th>{t("common.currency")}</Th><Th align="right">{t("settings.rate_to_myr")}</Th><Th>{t("settings.effective")}</Th><Th className="hidden md:table-cell">{t("settings.source")}</Th></tr></thead>
          <tbody>
            {(rates ?? []).length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-sm text-muted">{t("settings.no_rates")}</td></tr>}
            {(rates ?? []).map((r) => <tr key={r.id}><Td className="font-mono">{r.currency}</Td><Td align="right">{Number(r.rate_to_myr).toFixed(6)}</Td><Td>{formatDate(r.effective_date)}</Td><Td className="hidden text-muted md:table-cell">{r.source}</Td></tr>)}
          </tbody>
        </Table>
      </Card>
    );
  }

  return (
    <div>
      <PageHeader title={t("settings.title")} />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((k) => (
          <Link key={k} href={`/settings?tab=${k}`} className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm", tab === k ? "border-gold font-medium" : "border-transparent text-muted hover:text-foreground")}>{t(`settings.${k === "units" ? "units" : k}`)}</Link>
        ))}
      </div>
      {body}
    </div>
  );
}
