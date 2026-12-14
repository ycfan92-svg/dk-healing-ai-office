"use client";
import Link from "next/link";
import { Check, Ban, X, FilePen } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { decideExpense, voidExpense } from "../actions";

export function ExpenseActions({ id, status, isFinance, isOwner, inClaim, booked }: { id: string; status: string; isFinance: boolean; isOwner: boolean; inClaim: boolean; booked: boolean }) {
  const { t } = useT();
  const canDecide = isFinance && !inClaim && ["pending_approval", "draft", "rejected"].includes(status);
  const canVoid = status !== "void" && (isFinance || (isOwner && ["draft", "pending_approval", "rejected"].includes(status) && !inClaim));
  return (
    <>
      {canDecide && <ActionButton size="sm" action={() => decideExpense(id, true)}><Check />{t("exp.approve")}</ActionButton>}
      {canDecide && status !== "rejected" && (
        <ActionButton size="sm" variant="outline" note={{ label: t("common.reason"), required: true }} action={(v) => decideExpense(id, false, v.note)}><X />{t("exp.reject")}</ActionButton>
      )}
      {isFinance && status === "approved" && (booked || inClaim) && (
        <Button asChild size="sm" variant="outline"><Link href={`/expenses/${id}/edit?mode=correct`}><FilePen />{t("exp.correction")}</Link></Button>
      )}
      {canVoid && (
        <ActionButton size="sm" variant="ghost" className="text-danger" confirm={{ title: t("exp.void_title"), description: t("exp.void_desc") }}
          note={{ label: t("common.reason"), required: true }} action={(v) => voidExpense(id, v.note)}><Ban />{t("common.void")}</ActionButton>
      )}
    </>
  );
}
