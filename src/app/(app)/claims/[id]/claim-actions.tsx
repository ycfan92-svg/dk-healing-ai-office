"use client";
import { ActionButton } from "@/components/action-button";
import { useT } from "@/lib/i18n/client";
import type { ClaimAction } from "@/lib/claims";
import { transitionClaim } from "../actions";

export function ClaimActions({ id, actions, accounts }: { id: string; actions: ClaimAction[]; accounts: { value: string; label: string }[] }) {
  const { t } = useT();
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      {actions.map((a) => (
        <ActionButton
          key={a.to}
          size="sm"
          variant={a.tone === "primary" ? "default" : a.tone === "danger" ? "danger" : "outline"}
          confirm={a.tone === "danger" || a.needsNote || a.needsPayment || a.to === "approved" ? { title: t(`clm.action.${a.label}`) } : undefined}
          note={a.needsNote ? { label: t("common.reason"), required: true } : a.to === "approved" ? { label: t("common.remarks") } : undefined}
          extra={a.needsPayment ? [
            { name: "payment_reference", label: t("clm.payment_ref"), required: true },
            { name: "reimbursed_at", label: t("clm.reimbursement_date"), type: "date", required: true, defaultValue: today },
            { name: "account_id", label: "Paid from account (posts money-out)", type: "select", options: accounts },
          ] : []}
          action={(v) => transitionClaim(id, a.to, v)}
        >
          {t(`clm.action.${a.label}`)}
        </ActionButton>
      ))}
    </>
  );
}
