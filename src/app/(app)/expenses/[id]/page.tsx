import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { getHistory } from "@/lib/history";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, titleCase } from "@/lib/utils";
import { isFinance } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DL } from "@/components/detail";
import { AttachmentPanel } from "@/components/attachments";
import { HistoryList } from "@/components/history-list";
import { ExpenseActions } from "./expense-actions";
import { AccountantReviewCard } from "@/app/(app)/accountant/review-card";

export default async function ExpenseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const { t, locale } = await getT();
  const supabase = await createClient();
  const { data: e } = await supabase.from("v_expenses").select("*").eq("id", id).single();
  if (!e) notFound();
  const [{ data: atts }, history, { data: corrected }, { data: categories }] = await Promise.all([
    supabase.from("attachments").select("id, file_name, mime_type, size_bytes, kind, version, is_current, created_at, processed_path").eq("entity_type", "expense").eq("entity_id", id).order("created_at"),
    getHistory("expenses", id),
    supabase.from("expenses").select("id, ref_no").eq("corrects_expense_id", id),
    supabase.from("expense_categories").select("id, name").eq("is_active", true).order("sort_order"),
  ]);
  const fin = isFinance(s.role);
  const own = e.created_by === s.userId;
  const st = (k: string | null) => (k ? t(`status.${k}`) : "—");
  const editable = e.status !== "void" && e.accounting_status !== "booked" && (fin || (own && ["draft", "pending_approval", "rejected"].includes(e.status!)))
    && !(e.claim_status && ["pending_approval", "approved", "sent_to_accountant", "processing_payment", "reimbursed", "closed"].includes(e.claim_status));

  return (
    <div>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3"><span className="font-mono">{e.ref_no}</span><Badge tone={statusTone(e.status)}>{st(e.status)}</Badge></span>}
        description={`${e.vendor_name} · ${formatDate(e.transaction_date)}`}
        actions={
          <>
            {editable && <Button asChild variant="outline" size="sm"><Link href={`/expenses/${id}/edit`}><Pencil />{t("common.edit")}</Link></Button>}
            <ExpenseActions id={id} status={e.status!} isFinance={fin} isOwner={own} inClaim={!!e.claim_id && !["rejected", "cancelled"].includes(e.claim_status ?? "")} booked={e.accounting_status === "booked"} />
          </>
        }
      />
      {e.status === "void" && <p className="mb-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">VOID · {e.void_reason} · {formatDateTime(e.voided_at)}{(corrected ?? []).map((c) => <Link key={c.id} href={`/expenses/${c.id}`} className="ml-2 underline">→ {c.ref_no}</Link>)}</p>}
      {e.status === "rejected" && e.rejection_reason && <p className="mb-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">{t("status.rejected")}: {e.rejection_reason}</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title={t("common.details")} />
            <CardBody>
              <DL items={[
                { label: t("exp.transaction_date"), value: formatDate(e.transaction_date) },
                { label: t("exp.vendor"), value: e.vendor_name },
                { label: t("exp.category"), value: locale === "zh" && e.category_name_zh ? e.category_name_zh : e.category_name },
                { label: t("exp.project"), value: e.related_project },
                { label: t("exp.purpose"), value: e.description, wide: true },
                { label: t("exp.original_amount"), value: <span className="tabular">{formatMoney(e.original_amount, e.currency!)}</span> },
                { label: t("exp.exchange_rate"), value: e.currency === "MYR" ? "—" : <span className="tabular">{Number(e.exchange_rate)}</span> },
                { label: t("exp.amount_myr"), value: <span className="text-base font-semibold tabular">{formatMoney(e.amount_myr)}</span> },
                { label: t("exp.tax_amount"), value: <span className="tabular">{formatMoney(e.tax_amount, e.currency!)} ({formatMoney(e.tax_amount_myr)})</span> },
                { label: t("exp.receipt_no"), value: e.receipt_number },
                { label: t("exp.invoice_no"), value: e.invoice_number },
                { label: t("exp.payment_method"), value: e.payment_method ? titleCase(e.payment_method) : null },
                { label: t("exp.funding"), value: t(`exp.funding.${e.funding_source}`) },
                { label: t("exp.paid_by"), value: e.paid_by_name },
                { label: t("exp.reimbursement"), value: <span className="flex items-center gap-2"><Badge tone={statusTone(e.reimbursement_state)}>{st(e.reimbursement_state)}</Badge>{e.claim_id && <Link className="font-mono text-xs underline" href={`/claims/${e.claim_id}`}>{e.claim_ref}</Link>}</span> },
                { label: t("common.created_by"), value: `${e.created_by_name ?? ""} · ${formatDateTime(e.created_at)}` },
                ...(e.ai_extracted ? [{ label: "AI", value: "Extracted by AI OCR, confirmed by user" }] : []),
                ...(e.corrects_expense_id ? [{ label: t("exp.correction"), value: <Link href={`/expenses/${e.corrects_expense_id}`} className="underline">Corrects original record</Link> }] : []),
              ]} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("exp.receipt")} description="Original files are kept permanently. Re-uploading creates a new version." />
            <CardBody><AttachmentPanel attachments={atts ?? []} entityType="expense" entityId={id} canUpload={e.status !== "void" && (fin || own)} /></CardBody>
          </Card>
        </div>
        <div className="space-y-4">
          <AccountantReviewCard entityType="expense" entityId={id} entityRef={e.ref_no!} accountingStatus={e.accounting_status!} accountingCode={e.accounting_code} remarks={e.accountant_remarks}
            canReview={s.role === "accountant" || fin} categories={categories ?? []} categoryId={e.category_id} sentAt={e.sent_to_accountant_at} />
          {s.role === "owner" && <Card><CardHeader title={t("common.history")} /><CardBody><HistoryList items={history} /></CardBody></Card>}
        </div>
      </div>
    </div>
  );
}
