import Link from "next/link";
import { Plus } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { pageRange, PAGE_SIZE } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { formatDate, pgSearch } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { ExportButton, FilterBar, Pagination } from "@/components/filter-bar";

export const metadata = { title: "Supplier Invoices" };

export default async function SupplierInvoicesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireCapability("supplier_invoices.manage");
  const { t } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const { from, to, page } = pageRange(Number(sp.page));
  let q = supabase.from("v_supplier_invoices").select("id, ref_no, supplier_name, supplier_invoice_number, invoice_date, due_date, currency, total_amount, outstanding_amount, effective_status, category_name, expense_id", { count: "exact" });
  if (sp.q) { const x = pgSearch(sp.q); q = q.or(`supplier_name.ilike.%${x}%,supplier_invoice_number.ilike.%${x}%,ref_no.ilike.%${x}%`); }
  if (sp.status === "due") q = q.in("effective_status", ["overdue", "due_soon"]);
  else if (sp.status) q = q.eq("effective_status", sp.status);
  if (sp.from) q = q.gte("invoice_date", sp.from);
  if (sp.to) q = q.lte("invoice_date", sp.to);
  const { data: rows, count } = await q.order("due_date", { ascending: true, nullsFirst: false }).range(from, to);
  return (
    <div>
      <PageHeader title={t("sup.title")} description={t("sup.subtitle")}
        actions={<><ExportButton report="supplier-invoices" label={t("common.export_excel")} /><Button asChild size="sm"><Link href="/supplier-invoices/new"><Plus />{t("sup.new")}</Link></Button></>} />
      <FilterBar filters={[{ name: "status", label: t("common.status"), options: ["unpaid", "partially_paid", "paid", "overdue", "due_soon", "cancelled"].map((v) => ({ value: v, label: t(`status.${v}`) })) }]} />
      <Card>
        <Table>
          <thead><tr><Th>{t("common.reference")}</Th><Th>{t("sup.supplier")}</Th><Th className="hidden md:table-cell">{t("inv.invoice_date")}</Th><Th>{t("inv.due_date")}</Th><Th align="right">{t("inv.total")}</Th><Th align="right">{t("sup.outstanding")}</Th><Th>{t("common.status")}</Th></tr></thead>
          <tbody>
            {(rows ?? []).length === 0 && <EmptyRow colSpan={7}>{t("common.no_records")}</EmptyRow>}
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="hover:bg-surface-2/50">
                <Td><Link href={`/supplier-invoices/${r.id}`} className="font-mono text-xs font-medium hover:text-gold">{r.ref_no}</Link></Td>
                <Td>{r.supplier_name}<span className="block text-xs text-muted">#{r.supplier_invoice_number}</span></Td>
                <Td className="hidden text-muted md:table-cell">{formatDate(r.invoice_date)}</Td>
                <Td className="text-muted">{formatDate(r.due_date)}</Td>
                <Td align="right">{formatMoney(r.total_amount, r.currency!)}</Td>
                <Td align="right" className="font-medium">{Number(r.outstanding_amount) > 0 && r.effective_status !== "cancelled" ? formatMoney(r.outstanding_amount, r.currency!) : "—"}</Td>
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
