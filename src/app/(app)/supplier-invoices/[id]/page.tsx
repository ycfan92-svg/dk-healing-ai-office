import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getAccounts } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { isFinance } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { DL } from "@/components/detail";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { AttachmentPanel } from "@/components/attachments";
import { AccountantReviewCard } from "@/app/(app)/accountant/review-card";
import { SupplierActions } from "./supplier-actions";

export default async function SupplierInvoiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const { t } = await getT();
  const supabase = await createClient();
  const { data: si } = await supabase.from("v_supplier_invoices").select("*").eq("id", id).single();
  if (!si) notFound();
  const fin = isFinance(s.role);
  const [{ data: pays }, { data: atts }, accounts, { data: cats }, { data: exp }] = await Promise.all([
    supabase.from("supplier_payments").select("*").eq("supplier_invoice_id", id).order("payment_date"),
    supabase.from("attachments").select("id, file_name, mime_type, size_bytes, kind, version, is_current, created_at, processed_path").eq("entity_type", "supplier_invoice").eq("entity_id", id),
    fin ? getAccounts() : Promise.resolve([]),
    supabase.from("expense_categories").select("id, name").eq("is_active", true).order("sort_order"),
    si.expense_id ? supabase.from("expenses").select("id, ref_no").eq("id", si.expense_id).single() : Promise.resolve({ data: null }),
  ]);
  return (
    <div className="space-y-4">
      <PageHeader
        title={<span className="flex items-center gap-3"><span className="font-mono">{si.ref_no}</span><Badge tone={statusTone(si.effective_status)}>{t(`status.${si.effective_status}`)}</Badge></span>}
        description={`${si.supplier_name} · #${si.supplier_invoice_number}`}
        actions={fin ? <SupplierActions id={id} status={si.payment_status!} outstanding={Number(si.outstanding_amount)} currency={si.currency!} hasExpense={!!si.expense_id} amountPaid={Number(si.amount_paid)}
          accounts={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))} /> : undefined}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title={t("common.details")} />
            <CardBody>
              <DL items={[
                { label: t("sup.supplier"), value: si.supplier_name }, { label: t("sup.invoice_no"), value: si.supplier_invoice_number },
                { label: t("inv.invoice_date"), value: formatDate(si.invoice_date) }, { label: t("inv.due_date"), value: formatDate(si.due_date) },
                { label: t("inv.total"), value: <span className="font-semibold tabular">{formatMoney(si.total_amount, si.currency!)}</span> },
                { label: t("sup.outstanding"), value: <span className="tabular">{formatMoney(si.outstanding_amount, si.currency!)}</span> },
                { label: t("exp.tax_amount"), value: formatMoney(si.tax_amount, si.currency!) }, { label: "MYR", value: formatMoney(si.total_myr) },
                { label: t("common.category"), value: si.category_name },
                { label: t("sup.linked_expense"), value: exp ? <Link className="font-mono underline" href={`/expenses/${exp.id}`}>{exp.ref_no}</Link> : "— (not yet recognised as an expense)" },
                { label: t("common.description"), value: si.description, wide: true },
                ...(si.cancel_reason ? [{ label: t("status.cancelled"), value: si.cancel_reason, wide: true }] : []),
              ]} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("sup.record_payment")} />
            <Table>
              <thead><tr><Th>{t("common.date")}</Th><Th>{t("inv.payment_method")}</Th><Th>{t("common.reference")}</Th><Th align="right">{t("common.amount")}</Th></tr></thead>
              <tbody>
                {(pays ?? []).length === 0 && <EmptyRow colSpan={4}>{t("common.no_records")}</EmptyRow>}
                {(pays ?? []).map((p) => <tr key={p.id} className={p.is_void ? "line-through opacity-50" : ""}><Td>{formatDate(p.payment_date)}</Td><Td>{p.method}</Td><Td>{p.reference}</Td><Td align="right">{formatMoney(p.amount, si.currency!)}</Td></tr>)}
              </tbody>
            </Table>
          </Card>
        </div>
        <div className="space-y-4">
          <AccountantReviewCard entityType="supplier_invoice" entityId={id} entityRef={si.ref_no!} accountingStatus={si.accounting_status!} accountingCode={si.accounting_code} remarks={si.accountant_remarks}
            canReview={fin || s.role === "accountant"} categories={cats ?? []} categoryId={si.category_id} sentAt={si.sent_to_accountant_at} />
          <Card><CardHeader title={t("common.attachments")} /><CardBody><AttachmentPanel attachments={atts ?? []} entityType="supplier_invoice" entityId={id} kind="invoice" canUpload={fin} /></CardBody></Card>
        </div>
      </div>
    </div>
  );
}
