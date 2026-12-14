import Link from "next/link";
import { Plus, ScanLine, Paperclip } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { getRefData, pageRange, PAGE_SIZE } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { formatDate, pgSearch } from "@/lib/utils";
import { isFinance } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { ExportButton, FilterBar, Pagination } from "@/components/filter-bar";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireCapability("expenses.create");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const { categories, currencies } = await getRefData();
  const supabase = await createClient();
  const { from, to, page } = pageRange(Number(sp.page));

  let q = supabase.from("v_expenses").select("id, ref_no, transaction_date, vendor_name, category_name, category_name_zh, description, currency, original_amount, amount_myr, status, funding_source, reimbursement_state, accounting_status, receipt_missing, paid_by_name, claim_ref", { count: "exact" });
  if (sp.q) { const s = pgSearch(sp.q); q = q.or(`vendor_name.ilike.%${s}%,ref_no.ilike.%${s}%,description.ilike.%${s}%,receipt_number.ilike.%${s}%,invoice_number.ilike.%${s}%`); }
  if (sp.status) q = q.eq("status", sp.status as "approved"); else q = q.neq("status", "void");
  if (sp.category) q = q.eq("category_id", sp.category);
  if (sp.funding) q = q.eq("funding_source", sp.funding);
  if (sp.reimbursement) q = q.eq("reimbursement_state", sp.reimbursement);
  if (sp.accounting) q = q.eq("accounting_status", sp.accounting as "booked");
  if (sp.currency) q = q.eq("currency", sp.currency);
  if (sp.receipt === "missing") q = q.eq("receipt_missing", true);
  if (sp.from) q = q.gte("transaction_date", sp.from);
  if (sp.to) q = q.lte("transaction_date", sp.to);
  if (!isFinance(session.role)) q = q.or(`created_by.eq.${session.userId},paid_by.eq.${session.userId}`);
  const { data: rows, count } = await q.order("transaction_date", { ascending: false }).order("created_at", { ascending: false }).range(from, to);
  const total = (rows ?? []).reduce((a, r) => a + Number(r.amount_myr), 0);
  const st = (k: string) => t(`status.${k}`);

  return (
    <div>
      <PageHeader
        title={t("exp.title")}
        description={t("exp.subtitle")}
        actions={
          <>
            <ExportButton report="expenses" label={t("common.export_excel")} />
            <Button asChild variant="outline" size="sm"><Link href="/scanner"><ScanLine />{t("nav.scan")}</Link></Button>
            <Button asChild size="sm"><Link href="/expenses/new"><Plus />{t("exp.add")}</Link></Button>
          </>
        }
      />
      <FilterBar filters={[
        { name: "status", label: t("common.status"), options: ["draft", "pending_approval", "approved", "rejected", "void"].map((v) => ({ value: v, label: st(v) })) },
        { name: "category", label: t("common.category"), options: categories.map((c) => ({ value: c.id, label: locale === "zh" && c.name_zh ? c.name_zh : c.name })) },
        { name: "funding", label: t("exp.funding"), options: [{ value: "company", label: t("exp.funding.company") }, { value: "personal", label: t("exp.funding.personal") }] },
        { name: "reimbursement", label: t("exp.reimbursement"), options: ["company_paid", "unclaimed", "claimed", "reimbursed"].map((v) => ({ value: v, label: st(v) })) },
        { name: "accounting", label: t("exp.accounting_status"), options: ["not_sent", "pending_review", "reviewed", "query", "missing_documents", "booked"].map((v) => ({ value: v, label: st(v) })) },
        { name: "currency", label: t("common.currency"), options: currencies.map((c) => ({ value: c.code, label: c.code })) },
        { name: "receipt", label: t("exp.receipt"), options: [{ value: "missing", label: t("exp.missing_receipt") }] },
      ]} />
      <Card>
        <Table>
          <thead>
            <tr>
              <Th>{t("exp.id")}</Th><Th>{t("common.date")}</Th><Th>{t("exp.vendor")}</Th><Th className="hidden md:table-cell">{t("common.category")}</Th>
              <Th align="right">{t("exp.original_amount")}</Th><Th align="right">{t("exp.amount_myr")}</Th><Th>{t("common.status")}</Th>
              <Th className="hidden lg:table-cell">{t("exp.reimbursement")}</Th><Th className="hidden xl:table-cell">{t("exp.accounting_status")}</Th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).length === 0 && <EmptyRow colSpan={9}>{t("common.no_records")}</EmptyRow>}
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="hover:bg-surface-2/50">
                <Td><Link href={`/expenses/${r.id}`} className="font-mono text-xs font-medium hover:text-gold">{r.ref_no}</Link>{r.receipt_missing && <span title={t("exp.missing_receipt")} className="ml-1.5 inline-block text-warning"><Paperclip className="inline size-3" />!</span>}</Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(r.transaction_date)}</Td>
                <Td><Link href={`/expenses/${r.id}`} className="block max-w-56 truncate">{r.vendor_name}</Link><span className="block max-w-56 truncate text-xs text-muted">{r.paid_by_name ? `${r.paid_by_name}` : ""}</span></Td>
                <Td className="hidden text-muted md:table-cell">{locale === "zh" && r.category_name_zh ? r.category_name_zh : r.category_name}</Td>
                <Td align="right" className="whitespace-nowrap text-muted">{r.currency !== "MYR" ? formatMoney(r.original_amount, r.currency!) : ""}</Td>
                <Td align="right" className="whitespace-nowrap font-medium">{formatMoney(r.amount_myr)}</Td>
                <Td><Badge tone={statusTone(r.status)}>{st(r.status!)}</Badge></Td>
                <Td className="hidden lg:table-cell"><Badge tone={statusTone(r.reimbursement_state)}>{st(r.reimbursement_state!)}</Badge>{r.claim_ref && <span className="ml-1 font-mono text-[10px] text-muted">{r.claim_ref}</span>}</Td>
                <Td className="hidden xl:table-cell"><Badge tone={statusTone(r.accounting_status)}>{st(r.accounting_status!)}</Badge></Td>
              </tr>
            ))}
          </tbody>
          {(rows ?? []).length > 0 && (
            <tfoot><tr><Td colSpan={5} className="text-xs text-muted">{t("common.total")} ({t("common.page").toLowerCase()})</Td><Td align="right" className="font-semibold">{formatMoney(total)}</Td><Td colSpan={3} /></tr></tfoot>
          )}
        </Table>
      </Card>
      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} />
    </div>
  );
}
