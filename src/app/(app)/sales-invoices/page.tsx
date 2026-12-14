import Link from "next/link";
import { Plus } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { pageRange, PAGE_SIZE } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { formatDate, pgSearch } from "@/lib/utils";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { ExportButton, FilterBar, Pagination } from "@/components/filter-bar";

export const metadata = { title: "Sales Invoices" };

export default async function SalesInvoicesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireCapability("invoices.view");
  const { t } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const { from, to, page } = pageRange(Number(sp.page));
  let q = supabase.from("v_sales_invoices").select("id, ref_no, customer_name, invoice_date, due_date, currency, total, balance_due, effective_status, business_unit_name, einvoice_status", { count: "exact" });
  if (sp.q) { const x = pgSearch(sp.q); q = q.or(`ref_no.ilike.%${x}%,customer_name.ilike.%${x}%,customer_email.ilike.%${x}%`); }
  if (sp.status === "outstanding") q = q.in("status", ["issued", "unpaid", "partially_paid"]);
  else if (sp.status) q = q.eq("effective_status", sp.status);
  if (sp.currency) q = q.eq("currency", sp.currency);
  if (sp.from) q = q.gte("invoice_date", sp.from);
  if (sp.to) q = q.lte("invoice_date", sp.to);
  const { data: rows, count } = await q.order("invoice_date", { ascending: false }).order("ref_no", { ascending: false }).range(from, to);
  return (
    <div>
      <PageHeader title={t("inv.title")} description={t("inv.subtitle")}
        actions={<><ExportButton report="sales-invoices" label={t("common.export_excel")} />{can(s.role, "invoices.manage") && <Button asChild size="sm"><Link href="/sales-invoices/new"><Plus />{t("inv.new")}</Link></Button>}</>} />
      <FilterBar filters={[
        { name: "status", label: t("common.status"), options: ["draft", "issued", "partially_paid", "paid", "overdue", "cancelled", "refunded", "outstanding"].map((v) => ({ value: v, label: v === "outstanding" ? t("dash.outstanding_invoices") : t(`status.${v}`) })) },
        { name: "currency", label: t("common.currency"), options: ["MYR", "SGD", "CNY", "USD", "GBP"].map((c) => ({ value: c, label: c })) },
      ]} />
      <Card>
        <Table>
          <thead><tr><Th>{t("inv.number")}</Th><Th>{t("inv.customer")}</Th><Th className="hidden md:table-cell">{t("inv.invoice_date")}</Th><Th className="hidden md:table-cell">{t("inv.due_date")}</Th><Th align="right">{t("inv.total")}</Th><Th align="right">{t("inv.balance")}</Th><Th>{t("common.status")}</Th></tr></thead>
          <tbody>
            {(rows ?? []).length === 0 && <EmptyRow colSpan={7}>{t("common.no_records")}</EmptyRow>}
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="hover:bg-surface-2/50">
                <Td><Link href={`/sales-invoices/${r.id}`} className="font-mono text-xs font-medium hover:text-gold">{r.ref_no}</Link></Td>
                <Td>{r.customer_name}<span className="block text-xs text-muted">{r.business_unit_name}</span></Td>
                <Td className="hidden text-muted md:table-cell">{formatDate(r.invoice_date)}</Td>
                <Td className="hidden text-muted md:table-cell">{formatDate(r.due_date)}</Td>
                <Td align="right">{formatMoney(r.total, r.currency!)}</Td>
                <Td align="right" className="font-medium">{Number(r.balance_due) > 0 && !["draft", "cancelled"].includes(r.effective_status!) ? formatMoney(r.balance_due, r.currency!) : "—"}</Td>
                <Td><Badge tone={statusTone(r.effective_status)}>{t(`status.${r.effective_status}`)}</Badge></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} />
    </div>
  );
}
