import { FileSpreadsheet } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { resolvePeriod } from "@/lib/periods";
import { formatMoney, num } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PeriodFilter } from "@/components/period-filter";

function Line({ label, value, bold, indent }: { label: string; value: number; bold?: boolean; indent?: boolean }) {
  return (
    <div className={`flex justify-between py-1.5 text-sm ${bold ? "border-t border-border font-semibold" : ""} ${indent ? "pl-4 text-muted" : ""}`}><span>{label}</span><span className="tabular">{formatMoney(value)}</span></div>
  );
}

export const metadata = { title: "Financial Reports" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireCapability("reports.export");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const p = resolvePeriod(sp.period ?? "last_month", sp.from, sp.to);
  const supabase = await createClient();
  const [rev, exp, inc] = await Promise.all([
    supabase.rpc("revenue_by_business_unit", { p_from: p.from, p_to: p.to }),
    supabase.rpc("expense_by_category", { p_from: p.from, p_to: p.to }),
    supabase.from("income_records").select("gateway_fee, exchange_rate").eq("is_void", false).gte("income_date", p.from).lte("income_date", p.to).limit(10000),
  ]);
  const revenue = (rev.data ?? []).reduce((a, r) => a + num(r.amount), 0);
  const expenses = (exp.data ?? []).reduce((a, r) => a + num(r.amount), 0);
  const fees = (inc.data ?? []).reduce((a, r) => a + num(r.gateway_fee) * num(r.exchange_rate), 0);
  const qs = `period=custom&from=${p.from}&to=${p.to}`;
  return (
    <div>
      <PageHeader title={t("rep.pnl")} description={`${formatDate(p.from)} – ${formatDate(p.to)} · ${t("rep.pnl_desc")}`}
        actions={<><PeriodFilter value={p.key} from={p.from} to={p.to} /><Button asChild size="sm"><a href={`/api/exports/pnl?${qs}`}><FileSpreadsheet />{t("common.export_excel")}</a></Button></>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={t("rep.pnl")} />
          <CardBody>
            <p className="pb-1 text-xs font-semibold uppercase tracking-wide text-gold">{t("rev.title")}</p>
            {(rev.data ?? []).length === 0 && <p className="py-1 pl-4 text-sm text-muted">—</p>}
            {(rev.data ?? []).map((r) => <Line key={r.business_unit} label={locale === "zh" && r.business_unit_zh ? r.business_unit_zh : r.business_unit} value={num(r.amount)} indent />)}
            <Line label={t("rep.total_revenue")} value={revenue} bold />
            <p className="pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-gold">{t("rep.operating_expenses")}</p>
            {(exp.data ?? []).length === 0 && <p className="py-1 pl-4 text-sm text-muted">—</p>}
            {(exp.data ?? []).map((r) => <Line key={r.category} label={locale === "zh" && r.category_zh ? r.category_zh : r.category} value={num(r.amount)} indent />)}
            <Line label={t("rep.total_expenses")} value={expenses} bold />
            <div className="mt-3 flex justify-between rounded-lg bg-surface-2 px-3 py-2 text-base font-semibold"><span>{t("rep.net_profit")}</span><span className={revenue - expenses < 0 ? "text-danger" : ""}>{formatMoney(revenue - expenses)}</span></div>
            <p className="mt-3 text-xs text-muted">{t("rep.memo_fees", { amount: formatMoney(fees) })}</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("rep.basis")} />
          <CardBody className="space-y-2 text-sm text-muted">
            <p>{t("rep.basis_1")}</p><p>{t("rep.basis_2")}</p><p>{t("rep.basis_3")}</p><p>{t("rep.basis_4")}</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
