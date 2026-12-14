import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown, Pencil, Receipt } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAccounts } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { env } from "@/lib/env";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/utils";
import { can, isFinance } from "@/lib/permissions";
import { emailConfigured } from "@/lib/email";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DL } from "@/components/detail";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { AttachmentPanel } from "@/components/attachments";
import { InvoiceActions, PaymentVoid } from "./invoice-actions";
import { AccountantReviewCard } from "@/app/(app)/accountant/review-card";

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  if (!can(s.role, "invoices.view") && s.role !== "accountant") redirect("/forbidden");
  const redact = s.role === "accountant"; // accountants do not see customer contact details
  const { t } = await getT();
  const supabase = await createClient();
  const { data: inv } = await supabase.from("v_sales_invoices").select("*").eq("id", id).single();
  if (!inv) notFound();
  const manage = can(s.role, "invoices.manage");
  const [{ data: items }, { data: payments }, { data: atts }, accounts] = await Promise.all([
    supabase.from("sales_invoice_items").select("*").eq("invoice_id", id).order("position"),
    supabase.from("invoice_payments").select("*").eq("invoice_id", id).order("payment_date"),
    supabase.from("attachments").select("id, file_name, mime_type, size_bytes, kind, version, is_current, created_at, processed_path").eq("entity_type", "sales_invoice").eq("entity_id", id),
    manage ? getAccounts() : Promise.resolve([]),
  ]);
  const paidNet = Number(inv.amount_paid) - Number(inv.amount_refunded);

  return (
    <div className="space-y-4">
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3"><span className="font-mono">{inv.ref_no}</span><Badge tone={statusTone(inv.effective_status)}>{t(`status.${inv.effective_status}`)}</Badge></span>}
        description={`${inv.customer_name} · ${formatMoney(inv.total, inv.currency!)}`}
        actions={<>
          {inv.status === "draft" && manage && <Button asChild variant="outline" size="sm"><Link href={`/sales-invoices/${id}/edit`}><Pencil />{t("common.edit")}</Link></Button>}
          <Button asChild variant="outline" size="sm"><a href={`/api/pdf/invoice/${id}`} target="_blank" rel="noreferrer"><FileDown />{t("inv.pdf")}</a></Button>
          {manage && <InvoiceActions id={id} status={inv.status!} balance={Number(inv.balance_due)} paidNet={paidNet} currency={inv.currency!} payLink={`${env.appUrl}/pay/${inv.public_token}`}
            defaultEmail={inv.customer_email ?? ""} emailReady={emailConfigured()} accounts={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))} />}
        </>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title={t("inv.items")} />
            <Table>
              <thead><tr><Th>{t("common.description")}</Th><Th align="right">{t("inv.qty")}</Th><Th align="right">{t("inv.unit_price")}</Th><Th align="right" className="hidden sm:table-cell">{t("inv.discount")}</Th><Th align="right" className="hidden sm:table-cell">{t("inv.tax")}</Th><Th align="right">{t("inv.line_total")}</Th></tr></thead>
              <tbody>
                {(items ?? []).map((i) => (
                  <tr key={i.id}><Td>{i.description}</Td><Td align="right">{Number(i.quantity)}</Td><Td align="right">{formatMoney(i.unit_price, inv.currency!)}</Td>
                    <Td align="right" className="hidden sm:table-cell">{Number(i.discount) ? formatMoney(i.discount, inv.currency!) : "—"}</Td><Td align="right" className="hidden sm:table-cell">{Number(i.tax_rate) ? `${Number(i.tax_rate)}%` : "—"}</Td><Td align="right" className="font-medium">{formatMoney(i.line_total, inv.currency!)}</Td></tr>
                ))}
              </tbody>
              <tfoot>
                <tr><Td colSpan={5} className="text-muted">{t("inv.subtotal")}</Td><Td align="right">{formatMoney(inv.subtotal, inv.currency!)}</Td></tr>
                {Number(inv.discount_total) > 0 && <tr><Td colSpan={5} className="text-muted">{t("inv.discount")}</Td><Td align="right">-{formatMoney(inv.discount_total, inv.currency!)}</Td></tr>}
                <tr><Td colSpan={5} className="text-muted">{t("inv.tax")}</Td><Td align="right">{formatMoney(inv.tax_total, inv.currency!)}</Td></tr>
                <tr><Td colSpan={5} className="font-semibold">{t("inv.total")}</Td><Td align="right" className="text-base font-semibold">{formatMoney(inv.total, inv.currency!)}</Td></tr>
                <tr><Td colSpan={5} className="text-muted">{t("inv.paid")}</Td><Td align="right">{formatMoney(paidNet, inv.currency!)}</Td></tr>
                <tr><Td colSpan={5} className="font-semibold">{t("inv.balance")}</Td><Td align="right" className="font-semibold">{formatMoney(inv.balance_due, inv.currency!)}</Td></tr>
              </tfoot>
            </Table>
          </Card>
          <Card>
            <CardHeader title={t("inv.record_payment")} description="Each payment automatically creates a revenue record (counted once) and, if an account is chosen, a bank transaction." />
            <Table>
              <thead><tr><Th>{t("inv.receipt")}</Th><Th>{t("common.date")}</Th><Th className="hidden sm:table-cell">{t("inv.payment_method")}</Th><Th className="hidden sm:table-cell">{t("common.reference")}</Th><Th align="right">{t("common.amount")}</Th><Th /></tr></thead>
              <tbody>
                {(payments ?? []).length === 0 && <EmptyRow colSpan={6}>{t("common.no_records")}</EmptyRow>}
                {(payments ?? []).map((p) => (
                  <tr key={p.id} className={p.is_void ? "opacity-50 line-through" : ""}>
                    <Td><a href={`/api/pdf/receipt/${p.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs hover:text-gold"><Receipt className="size-3" />{p.receipt_no}</a>{p.kind === "refund" && <Badge tone="danger" className="ml-2">{t("status.refunded")}</Badge>}</Td>
                    <Td>{formatDate(p.payment_date)}</Td><Td className="hidden sm:table-cell">{p.method}</Td><Td className="hidden sm:table-cell">{p.reference}</Td>
                    <Td align="right">{p.kind === "refund" ? "-" : ""}{formatMoney(p.amount, inv.currency!)}</Td>
                    <Td>{manage && !p.is_void && <PaymentVoid paymentId={p.id} invoiceId={id} />}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title={t("common.details")} />
            <CardBody>
              <DL cols={2} items={[
                { label: t("inv.invoice_date"), value: formatDate(inv.invoice_date) }, { label: t("inv.due_date"), value: formatDate(inv.due_date) },
                { label: t("inv.business_unit"), value: inv.business_unit_name }, { label: t("common.currency"), value: inv.currency !== "MYR" ? `${inv.currency} @ ${Number(inv.exchange_rate)} (${formatMoney(inv.total_myr)})` : "MYR" },
                ...(redact ? [] : [{ label: t("inv.billing_address"), value: inv.billing_address, wide: true },
                { label: "Email", value: inv.customer_email }, { label: "Phone", value: inv.customer_phone }]),
                { label: t("inv.payment_terms"), value: inv.payment_terms, wide: true },
                { label: "Issued", value: formatDateTime(inv.issued_at) },
                ...(inv.status === "cancelled" ? [{ label: t("status.cancelled"), value: `${formatDateTime(inv.cancelled_at)} · ${inv.cancel_reason}`, wide: true }] : []),
              ]} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("inv.einvoice")} action={<Badge>{inv.einvoice_status?.replace("_", " ")}</Badge>} />
            <CardBody><p className="text-xs text-muted">{t("inv.einvoice_note")}</p></CardBody>
          </Card>
          {(isFinance(s.role) || s.role === "accountant") && (
            <AccountantReviewCard entityType="sales_invoice" entityId={id} entityRef={inv.ref_no!} accountingStatus={inv.accounting_status!} accountingCode={inv.accounting_code} remarks={inv.accountant_remarks} canReview sentAt={inv.sent_to_accountant_at} />
          )}
          <Card><CardHeader title={t("common.attachments")} /><CardBody><AttachmentPanel attachments={atts ?? []} entityType="sales_invoice" entityId={id} kind="supporting" canUpload={manage} /></CardBody></Card>
        </div>
      </div>
    </div>
  );
}
