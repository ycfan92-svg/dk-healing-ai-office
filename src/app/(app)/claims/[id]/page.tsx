import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getAccounts } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/utils";
import { isFinance } from "@/lib/permissions";
import { availableClaimActions, CLAIM_FLOW, type ClaimStatus } from "@/lib/claims";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DL } from "@/components/detail";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { ClaimActions } from "./claim-actions";
import { ClaimItemsEditor, ClaimDetailsEditor } from "./claim-editors";
import { AccountantReviewCard } from "@/app/(app)/accountant/review-card";

export default async function ClaimDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const { t } = await getT();
  const supabase = await createClient();
  const { data: c } = await supabase.from("claims").select("*").eq("id", id).single();
  if (!c) notFound();
  const fin = isFinance(s.role);
  const isClaimant = c.claimant_id === s.userId || c.created_by === s.userId;
  const editable = ["draft", "returned_for_amendment", "missing_documents"].includes(c.status) && (isClaimant || fin);
  const [{ data: items }, { data: history }, accounts, eligibleRes] = await Promise.all([
    supabase.from("v_expenses").select("id, ref_no, transaction_date, vendor_name, category_name, description, currency, original_amount, amount_myr, receipt_missing, status").eq("claim_id", id).order("transaction_date"),
    supabase.from("claim_status_history").select("id, from_status, to_status, note, changed_at, profiles:changed_by(full_name)").eq("claim_id", id).order("changed_at"),
    fin ? getAccounts() : Promise.resolve([]),
    editable
      ? supabase.from("v_expenses").select("id, ref_no, transaction_date, vendor_name, amount_myr").eq("paid_by", c.claimant_id).eq("funding_source", "personal").eq("reimbursement_state", "unclaimed").neq("status", "void")
      : Promise.resolve({ data: [] }),
  ]);
  const actions = availableClaimActions(c.status as ClaimStatus, { role: s.role, isClaimant, itemCount: c.item_count });
  const stepIdx = CLAIM_FLOW.indexOf(c.status as ClaimStatus);

  return (
    <div className="space-y-4">
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3"><span className="font-mono">{c.ref_no}</span><Badge tone={statusTone(c.status)}>{t(`status.${c.status}`)}</Badge>{c.claim_type === "director_advance" && <Badge tone="gold">{t("clm.type.director_advance")}</Badge>}</span>}
        description={`${c.claimant_name} · ${formatMoney(c.total_amount)}`}
        actions={<>
          <Button asChild variant="outline" size="sm"><a href={`/api/pdf/claim/${id}`} target="_blank" rel="noreferrer"><FileDown />{t("clm.print")}</a></Button>
          <ClaimActions id={id} actions={actions} accounts={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))} />
        </>}
      />

      {stepIdx >= 0 && (
        <ol className="flex flex-wrap gap-x-1 gap-y-2 text-[11px]">
          {CLAIM_FLOW.filter((x) => x !== "submitted").map((step, i, arr) => {
            const idx = CLAIM_FLOW.indexOf(step);
            const done = idx <= stepIdx;
            return <li key={step} className={`flex items-center gap-1 ${done ? "text-foreground" : "text-muted/60"}`}><span className={`size-1.5 rounded-full ${done ? "bg-gold" : "bg-border"}`} />{t(`status.${step}`)}{i < arr.length - 1 && <span className="mx-1 text-border">—</span>}</li>;
          })}
        </ol>
      )}
      {c.approver_remarks && ["rejected", "returned_for_amendment", "missing_documents"].includes(c.status) && <p className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">{c.approver_remarks}</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title={t("clm.select_expenses")} action={editable ? <ClaimItemsEditor claimId={id} current={(items ?? []).map((i) => ({ id: i.id!, label: `${i.ref_no} · ${i.vendor_name} · ${formatMoney(i.amount_myr)}` }))} eligible={(eligibleRes.data ?? []).map((i) => ({ id: i.id!, label: `${i.ref_no} · ${i.vendor_name} · ${formatMoney(i.amount_myr)}` }))} /> : undefined} />
            <Table>
              <thead><tr><Th>{t("exp.id")}</Th><Th>{t("common.date")}</Th><Th>{t("exp.vendor")}</Th><Th className="hidden md:table-cell">{t("common.category")}</Th><Th align="right">{t("exp.original_amount")}</Th><Th align="right">MYR</Th></tr></thead>
              <tbody>
                {(items ?? []).length === 0 && <EmptyRow colSpan={6}>{t("common.no_records")}</EmptyRow>}
                {(items ?? []).map((i) => (
                  <tr key={i.id}>
                    <Td><Link href={`/expenses/${i.id}`} className="font-mono text-xs hover:text-gold">{i.ref_no}</Link>{i.receipt_missing && <Badge tone="warning" className="ml-2">{t("exp.missing_receipt")}</Badge>}</Td>
                    <Td className="whitespace-nowrap text-muted">{formatDate(i.transaction_date)}</Td>
                    <Td>{i.vendor_name}<span className="block max-w-64 truncate text-xs text-muted">{i.description}</span></Td>
                    <Td className="hidden text-muted md:table-cell">{i.category_name}</Td>
                    <Td align="right" className="text-muted">{formatMoney(i.original_amount, i.currency!)}</Td>
                    <Td align="right" className="font-medium">{formatMoney(i.amount_myr)}</Td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><Td colSpan={5} className="font-medium">{t("clm.total")}</Td><Td align="right" className="text-base font-semibold">{formatMoney(c.total_amount)}</Td></tr></tfoot>
            </Table>
          </Card>
          <Card>
            <CardHeader title={t("common.details")} action={editable ? <ClaimDetailsEditor claimId={id} initial={{ remarks: c.remarks ?? "", bank_name: c.bank_name ?? "", bank_account_name: c.bank_account_name ?? "", bank_account_number: c.bank_account_number ?? "" }} /> : undefined} />
            <CardBody>
              <DL items={[
                { label: t("clm.claimant"), value: c.claimant_name }, { label: t("clm.department"), value: c.department },
                { label: t("clm.period"), value: c.period_start ? `${formatDate(c.period_start)} – ${formatDate(c.period_end)}` : "—" }, { label: t("common.currency"), value: c.currency },
                { label: t("clm.bank"), value: [c.bank_name, c.bank_account_name, c.bank_account_number].filter(Boolean).join(" · ") || "—", wide: true },
                { label: t("clm.submission_date"), value: formatDateTime(c.submitted_at) }, { label: t("clm.approval_date"), value: formatDateTime(c.approved_at) },
                { label: t("clm.reimbursement_date"), value: formatDate(c.reimbursed_at) }, { label: t("clm.payment_ref"), value: c.payment_reference },
                { label: t("common.remarks"), value: c.remarks, wide: true },
              ]} />
              {c.claim_type === "director_advance" && <p className="mt-4 rounded-lg bg-gold-soft px-3 py-2 text-xs">{t("clm.advance_note")}</p>}
            </CardBody>
          </Card>
        </div>
        <div className="space-y-4">
          <AccountantReviewCard entityType="claim" entityId={id} entityRef={c.ref_no!} accountingStatus={c.accounting_status} accountingCode={c.accounting_code} remarks={c.accountant_remarks}
            canReview={s.role === "accountant" || fin} sentAt={c.sent_to_accountant_at} advanceTreatment={c.advance_treatment} showAdvance={c.claim_type === "director_advance"} />
          <Card>
            <CardHeader title={t("common.history")} />
            <CardBody>
              <ol className="space-y-3">
                {(history ?? []).map((h) => (
                  <li key={h.id} className="border-l-2 border-gold/40 pl-3 text-xs">
                    <p className="font-medium">{t(`status.${h.to_status}`)}</p>
                    {h.note && <p className="text-muted">“{h.note}”</p>}
                    <p className="text-muted">{(h.profiles as { full_name: string } | null)?.full_name ?? "system"} · {formatDateTime(h.changed_at)}</p>
                  </li>
                ))}
                {(history ?? []).length === 0 && <li className="text-xs text-muted">{t("status.draft")} · {formatDateTime(c.created_at)}</li>}
              </ol>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
