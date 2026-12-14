import Link from "next/link";
import { format, parseISO } from "date-fns";
import { AlertTriangle, CheckCircle2, Plus, ScanLine } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { resolvePeriod } from "@/lib/periods";
import { formatMoney, num } from "@/lib/money";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PeriodFilter } from "@/components/period-filter";
import { ProfitChart, RankBars, TrendChart } from "@/components/charts/dashboard-charts";
import { MyOverview } from "./my-overview";

export const metadata = { title: "Overview" };

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireSession();
  const { t, locale } = await getT();
  if (!can(session.role, "dashboard.view")) return <MyOverview session={session} />;

  const sp = await searchParams;
  const period = resolvePeriod(sp.period, sp.from, sp.to);
  const supabase = await createClient();

  // Trend: at least the last 6 months up to the period end
  const trendFrom = format(new Date(parseISO(period.to).getFullYear(), parseISO(period.to).getMonth() - 5, 1), "yyyy-MM-dd");
  const [summaryRes, trendRes, catRes, unitRes] = await Promise.all([
    supabase.rpc("dashboard_summary", { p_from: period.from, p_to: period.to }),
    supabase.rpc("dashboard_trends", { p_from: period.from < trendFrom ? period.from : trendFrom, p_to: period.to }),
    supabase.rpc("expense_by_category", { p_from: period.from, p_to: period.to }),
    supabase.rpc("revenue_by_business_unit", { p_from: period.from, p_to: period.to }),
  ]);
  const s = (summaryRes.data ?? {}) as Record<string, number>;
  const revenue = num(s.revenue), expenses = num(s.expenses), net = revenue - expenses;
  const cashNet = num(s.cash_in) - num(s.cash_out);
  const trend = (trendRes.data ?? []).map((r) => ({ month: format(parseISO(r.month), "MMM yy"), revenue: num(r.revenue), expenses: num(r.expenses), profit: num(r.revenue) - num(r.expenses) }));
  const cats = (catRes.data ?? []).map((r) => ({ name: (locale === "zh" && r.category_zh) || r.category, amount: num(r.amount), count: Number(r.count) }));
  const units = (unitRes.data ?? []).map((r) => ({ name: (locale === "zh" && r.business_unit_zh) || r.business_unit, amount: num(r.amount), count: Number(r.count) }));
  const q = `period=${period.key}${period.key === "custom" ? `&from=${period.from}&to=${period.to}` : ""}`;
  const range = `from=${period.from}&to=${period.to}`;

  // Deterministic daily summary built only from database figures (no generated numbers).
  const attention: { text: string; href: string; tone: "warn" | "ok" }[] = [];
  const zh = locale === "zh";
  if (num(s.pending_claims_count) > 0) attention.push({ tone: "warn", href: "/claims?status=pending_approval", text: zh ? `${s.pending_claims_count} 张报销单待批准，共 ${formatMoney(s.pending_claims_amount)}` : `${s.pending_claims_count} claim(s) awaiting approval — ${formatMoney(s.pending_claims_amount)}` });
  if (num(s.approved_claims_count) > 0) attention.push({ tone: "warn", href: "/claims?status=approved", text: zh ? `${s.approved_claims_count} 张已批准报销尚未付款，共 ${formatMoney(s.approved_claims_amount)}` : `${s.approved_claims_count} approved claim(s) not yet reimbursed — ${formatMoney(s.approved_claims_amount)}` });
  if (num(s.overdue_invoices_count) > 0) attention.push({ tone: "warn", href: "/sales-invoices?status=overdue", text: zh ? `${s.overdue_invoices_count} 张客户发票已逾期` : `${s.overdue_invoices_count} customer invoice(s) overdue` });
  if (num(s.upcoming_supplier_payments_count) > 0) attention.push({ tone: "warn", href: "/supplier-invoices?status=due", text: zh ? `${s.upcoming_supplier_payments_count} 张供应商发票将在 14 天内到期或已逾期，共 ${formatMoney(s.upcoming_supplier_payments_amount)}` : `${s.upcoming_supplier_payments_count} supplier invoice(s) due within 14 days or overdue — ${formatMoney(s.upcoming_supplier_payments_amount)}` });
  if (num(s.missing_receipts_count) > 0) attention.push({ tone: "warn", href: "/expenses?receipt=missing", text: zh ? `${s.missing_receipts_count} 笔支出缺少收据（${formatMoney(s.missing_receipts_amount)}）` : `${s.missing_receipts_count} expense(s) missing receipts (${formatMoney(s.missing_receipts_amount)})` });
  if (num(s.accountant_open_requests) > 0) attention.push({ tone: "warn", href: "/accountant?tab=requests", text: zh ? `会计师有 ${s.accountant_open_requests} 项补件要求待回复` : `Accountant has ${s.accountant_open_requests} open document request(s)` });
  if (num(s.unsent_expenses_count) > 0) attention.push({ tone: "warn", href: "/accountant/send", text: zh ? `${s.unsent_expenses_count} 笔已批准支出尚未发送给会计` : `${s.unsent_expenses_count} approved expense(s) not yet sent to the accountant` });
  if (attention.length === 0) attention.push({ tone: "ok", href: "/expenses", text: zh ? "目前没有需要处理的事项。" : "Nothing needs your attention right now." });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("dash.title")}
        description={`${t("dash.subtitle")} · ${period.from} → ${period.to}`}
        actions={
          <>
            <PeriodFilter value={period.key} from={period.from} to={period.to} />
            {can(session.role, "expenses.create") && <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex"><Link href="/scanner"><ScanLine />{t("nav.scan")}</Link></Button>}
            {can(session.role, "expenses.create") && <Button asChild size="sm"><Link href="/expenses/new"><Plus />{t("exp.add")}</Link></Button>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <Stat label={t("dash.revenue")} value={formatMoney(revenue)} sub={t("dash.records", { count: s.revenue_count ?? 0 })} href={`/revenue?${range}`} />
        <Stat label={t("dash.expenses")} value={formatMoney(expenses)} sub={t("dash.records", { count: s.expenses_count ?? 0 })} href={`/expenses?${range}&status=approved`} />
        <Stat label={t("dash.net")} value={formatMoney(net)} tone={net >= 0 ? "positive" : "negative"} href={`/reports?${q}`} />
        <Stat label={t("dash.cash_flow")} value={formatMoney(cashNet)} sub={t("dash.in_out", { in: formatMoney(s.cash_in, "MYR", { compact: true }), out: formatMoney(s.cash_out, "MYR", { compact: true }) })} href={`/bank?${range}`} />
        <Stat label={t("dash.bank_balance")} value={formatMoney(s.bank_balance)} sub={t("dash.accounts_n", { n: s.accounts_count ?? 0 })} href="/bank" />
        <Stat label={t("dash.pending_claims")} value={formatMoney(s.pending_claims_amount)} sub={t("dash.records", { count: s.pending_claims_count ?? 0 })} href="/claims?status=pending_approval" tone={num(s.pending_claims_count) ? "warning" : undefined} />
        <Stat label={t("dash.approved_claims")} value={formatMoney(s.approved_claims_amount)} sub={t("dash.records", { count: s.approved_claims_count ?? 0 })} href="/claims?status=approved" />
        <Stat label={t("dash.outstanding_invoices")} value={formatMoney(s.outstanding_invoices_amount)} sub={t("dash.records", { count: s.outstanding_invoices_count ?? 0 })} href="/sales-invoices?status=outstanding" />
        <Stat label={t("dash.paid_invoices")} value={formatMoney(s.paid_invoices_amount)} sub={t("dash.records", { count: s.paid_invoices_count ?? 0 })} href={`/sales-invoices?status=paid&${range}`} />
        <Stat label={t("dash.upcoming_payments")} value={formatMoney(s.upcoming_supplier_payments_amount)} sub={t("dash.records", { count: s.upcoming_supplier_payments_count ?? 0 })} href="/supplier-invoices?status=due" />
        <Stat label={t("dash.missing_receipts")} value={String(s.missing_receipts_count ?? 0)} sub={formatMoney(s.missing_receipts_amount)} href="/expenses?receipt=missing" tone={num(s.missing_receipts_count) ? "warning" : undefined} />
        <Stat label={t("dash.accountant_tasks")} value={String(num(s.accountant_open_requests) + num(s.accountant_pending_review))} sub={`${s.accountant_open_requests ?? 0} requests · ${s.accountant_pending_review ?? 0} in review`} href="/accountant" />
      </div>

      <Card>
        <CardHeader title={t("dash.ai_summary")} description={zh ? "根据数据库实时数据生成，每个数字可点击追溯至原始记录" : "Built from live database records — click any line to trace it to source records"} />
        <CardBody className="space-y-2">
          {attention.map((a, i) => (
            <Link key={i} href={a.href} className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
              {a.tone === "warn" ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />}
              <span>{a.text}</span>
            </Link>
          ))}
          {num(s.director_advance_outstanding) > 0 && (
            <Link href="/founder-advances" className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>{t("dash.director_advance")}: {formatMoney(s.director_advance_outstanding)}</span>
            </Link>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card><CardHeader title={t("dash.trend")} description="MYR" /><CardBody><TrendChart data={trend} labels={{ revenue: t("dash.revenue"), expenses: t("dash.expenses") }} /></CardBody></Card>
        <Card><CardHeader title={t("dash.profit")} description="MYR" /><CardBody><ProfitChart data={trend} label={t("dash.net")} /></CardBody></Card>
        <Card><CardHeader title={t("dash.by_category")} description={`${period.from} → ${period.to}`} /><CardBody>{cats.length ? <RankBars data={cats} /> : <p className="py-8 text-center text-sm text-muted">{t("dash.no_data")}</p>}</CardBody></Card>
        <Card><CardHeader title={t("dash.by_unit")} description={`${period.from} → ${period.to}`} /><CardBody>{units.length ? <RankBars data={units} /> : <p className="py-8 text-center text-sm text-muted">{t("dash.no_data")}</p>}</CardBody></Card>
      </div>
    </div>
  );
}
