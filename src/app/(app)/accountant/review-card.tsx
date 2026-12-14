"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { ActionButton } from "@/components/action-button";
import { useT } from "@/lib/i18n/client";
import { formatDateTime } from "@/lib/utils";
import { createAccountantRequest, reviewRecord } from "./actions";

type EntityType = "expense" | "claim" | "sales_invoice" | "supplier_invoice" | "income";

export function AccountantReviewCard({
  entityType, entityId, entityRef, accountingStatus, accountingCode, remarks, canReview, categories, categoryId, sentAt, advanceTreatment, showAdvance,
}: {
  entityType: EntityType; entityId: string; entityRef: string; accountingStatus: string; accountingCode: string | null; remarks: string | null; canReview: boolean;
  categories?: { id: string; name: string }[]; categoryId?: string | null; sentAt?: string | null; advanceTreatment?: string | null; showAdvance?: boolean;
}) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState({ status: accountingStatus, code: accountingCode ?? "", remarks: remarks ?? "", categoryId: categoryId ?? "", advance: advanceTreatment ?? "" });

  function save(statusOverride?: string) {
    start(async () => {
      const res = await reviewRecord({ entityType, entityId, status: (statusOverride ?? v.status) as "booked", code: v.code, remarks: v.remarks, categoryId: v.categoryId, advanceTreatment: v.advance });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(t("common.saved"));
      setEditing(false);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader title={t("exp.accounting_status")} action={<Badge tone={statusTone(accountingStatus)}>{t(`status.${accountingStatus}`)}</Badge>} />
      <CardBody className="space-y-3 text-sm">
        {!editing ? (
          <>
            <p><span className="text-muted">{t("acc.accounting_code")}:</span> {accountingCode ?? "—"}</p>
            <p><span className="text-muted">{t("exp.accountant_remarks")}:</span> {remarks ?? "—"}</p>
            {showAdvance && <p><span className="text-muted">{t("clm.advance_treatment")}:</span> {advanceTreatment ?? "—"}</p>}
            {sentAt && <p className="text-xs text-muted">{t("status.sent_to_accountant")}: {formatDateTime(sentAt)}</p>}
            {canReview && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{t("common.edit")}</Button>
                {accountingStatus !== "booked" && <Button size="sm" disabled={pending} onClick={() => save("booked")}>{t("acc.mark_booked")}</Button>}
                <ActionButton size="sm" variant="ghost" note={{ label: t("common.description"), required: true }}
                  action={(x) => createAccountantRequest({ entityType, entityId, entityRef, message: x.note, requestType: "missing_document" })}>
                  {t("acc.request_docs")}
                </ActionButton>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <Field label={t("common.status")}>
              <Select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })}>
                {["pending_review", "reviewed", "query", "missing_documents", "booked"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
              </Select>
            </Field>
            <Field label={t("acc.accounting_code")}><Input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} placeholder="e.g. 6100-000" /></Field>
            {categories && (
              <Field label={t("exp.category")}>
                <Select value={v.categoryId} onChange={(e) => setV({ ...v, categoryId: e.target.value })}>
                  <option value="">—</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            )}
            {showAdvance && <Field label={t("clm.advance_treatment")}><Input value={v.advance} onChange={(e) => setV({ ...v, advance: e.target.value })} placeholder="e.g. Amount due to director" /></Field>}
            <Field label={t("exp.accountant_remarks")}><Textarea value={v.remarks} onChange={(e) => setV({ ...v, remarks: e.target.value })} /></Field>
            <div className="flex gap-2"><Button size="sm" disabled={pending} onClick={() => save()}>{t("common.save")}</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>{t("common.cancel")}</Button></div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
