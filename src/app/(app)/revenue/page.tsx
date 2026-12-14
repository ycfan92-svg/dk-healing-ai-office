import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { getAccounts, getRefData, pageRange, PAGE_SIZE } from "@/lib/data";
import { formatMoney, num } from "@/lib/money";
import { formatDate, pgSearch } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { ExportButton, FilterBar, Pagination } from "@/components/filter-bar";
import { AddIncome, VoidIncome } from "./revenue-actions";

export const metadata = { title: "Revenue" };

export default async function RevenuePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireCapability("revenue.manage");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const { from, to, page } = pageRange(Number(sp.page));
  const [ref, accounts] = await Promise.all([getRefData(), getAccounts()]);
  const apply = <Q extends { gte: (c: string, v: string) => Q; lte: (c: string, v: string) => Q; eq: (c: string, v: string | boolean) => Q; or: (f: string) => Q }>(q: Q) => {
    if (sp.q) { const x = pgSearch(sp.q); q = q.or(`ref_no.ilike.%${x}%,customer_name.ilike.%${x}%,description.ilike.%${x}%,order_reference.ilike.%${x}%,payment_reference.ilike.%${x}%`); }
    if (sp.from) q = q.gte("income_date", sp.from);
    if (sp.to) q = q.lte("income_date", sp.to);
    if (sp.unit) q = q.eq("business_unit_id", sp.unit);
    if (sp.source) q = q.eq("source", sp.source);
    if (sp.void !== "1") q = q.eq("is_void", false);
    return q;
  };
  const { data: rows, count } = await apply(supabase.from("income_records").select("*, business_units(name, name_zh)", { count: "exact" })).order("income_date", { ascending: false }).order("ref_no", { ascending: false }).range(from, to);
  const { data: sums } = await apply(supabase.from("income_records").select("amount_myr, gateway_fee, exchange_rate, is_void")).limit(10000);
  const live = (sums ?? []).filter((r) => !r.is_void);
  const total = live.reduce((a, r) => a + num(r.amount_myr), 0);
  const fees = live.reduce((a, r) => a + num(r.gateway_fee) * num(r.exchange_rate), 0);
  const units = ref.businessUnits.filter((u) => u.is_active);

  return (
    <div>
      <PageHeader title={t("rev.title")} description={t("rev.subtitle")}
        actions={<><ExportButton report="revenue" label={t("common.export_excel")} />
          <AddIncome units={units.map((u) => ({ value: u.id, label: locale === "zh" && u.name_zh ? u.name_zh : u.name }))}
            currencies={ref.currencies.map((c) => ({ value: c.code, label: c.code }))} rates={Object.fromEntries(Object.entries(ref.latestRates).map(([k, v]) => [k, v.rate]))}
            accounts={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))} /></>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label={t("rev.total")} value={formatMoney(total)} sub={`${live.length} ${t("dash.records")}`} />
        <Stat label={t("rev.fees")} value={formatMoney(fees)} />
        <Stat label={t("rev.net")} value={formatMoney(total - fees)} />
      </div>
      <FilterBar filters={[
        { name: "unit", label: t("rev.unit"), options: units.map((u) => ({ value: u.id, label: locale === "zh" && u.name_zh ? u.name_zh : u.name })) },
        { name: "source", label: t("rev.source"), options: ["manual", "sales_invoice", "stripe", "website", "game", "api"].map((v) => ({ value: v, label: t(`rev.source.${v}`) })) },
        { name: "void", label: t("common.void"), options: [{ value: "1", label: t("rev.include_void") }] },
      ]} />
      <Card>
        <Table>
          <thead><tr><Th>{t("common.reference")}</Th><Th>{t("common.date")}</Th><Th className="hidden md:table-cell">{t("rev.unit")}</Th><Th>{t("rev.customer")}</Th><Th className="hidden lg:table-cell">{t("common.description")}</Th><Th align="right">{t("common.amount")}</Th><Th align="right" className="hidden sm:table-cell">MYR</Th><Th className="hidden md:table-cell">{t("exp.accounting_status")}</Th><Th /></tr></thead>
          <tbody>
            {(rows ?? []).length === 0 && <EmptyRow colSpan={9}>{t("common.no_records")}</EmptyRow>}
            {(rows ?? []).map((r) => {
              const bu = r.business_units as { name: string; name_zh: string | null } | null;
              return (
                <tr key={r.id} className={r.is_void ? "opacity-50" : "hover:bg-surface-2/50"}>
                  <Td className="whitespace-nowrap font-mono text-xs">{r.ref_no}{r.is_void && <Badge tone="danger" className="ml-2">{t("status.void")}</Badge>}</Td>
                  <Td className="whitespace-nowrap text-muted">{formatDate(r.income_date)}</Td>
                  <Td className="hidden md:table-cell">{bu ? (locale === "zh" && bu.name_zh ? bu.name_zh : bu.name) : "—"}</Td>
                  <Td>{r.customer_name ?? "—"}{r.invoice_id && <Link href={`/sales-invoices/${r.invoice_id}`} className="block text-xs text-gold">{t("rev.from_invoice")}</Link>}</Td>
                  <Td className="hidden max-w-xs truncate text-muted lg:table-cell">{r.description}</Td>
                  <Td align="right" className="font-medium">{formatMoney(r.amount, r.currency)}</Td>
                  <Td align="right" className="hidden text-muted sm:table-cell">{formatMoney(r.amount_myr)}</Td>
                  <Td className="hidden md:table-cell"><Badge tone={statusTone(r.accounting_status)}>{t(`status.${r.accounting_status}`)}</Badge></Td>
                  <Td align="right">{!r.is_void && !r.invoice_payment_id && <VoidIncome id={r.id} />}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} />
    </div>
  );
}
