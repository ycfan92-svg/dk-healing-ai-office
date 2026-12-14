"use client";
import { Ban, Receipt, Wallet } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { useT } from "@/lib/i18n/client";
import { cancelSupplierInvoice, createExpenseFromSupplierInvoice, recordSupplierPayment } from "../actions";

export function SupplierActions({ id, status, outstanding, currency, hasExpense, amountPaid, accounts }: { id: string; status: string; outstanding: number; currency: string; hasExpense: boolean; amountPaid: number; accounts: { value: string; label: string }[] }) {
  const { t } = useT();
  if (status === "cancelled") return null;
  return (
    <>
      {outstanding > 0 && (
        <ActionButton size="sm" extra={[
          { name: "payment_date", label: t("common.date"), type: "date", required: true, defaultValue: new Date().toISOString().slice(0, 10) },
          { name: "amount", label: `${t("common.amount")} (${currency})`, type: "number", required: true, defaultValue: outstanding.toFixed(2) },
          { name: "method", label: t("inv.payment_method"), defaultValue: "Bank transfer" }, { name: "reference", label: t("common.reference") },
          { name: "account_id", label: "Paid from account", type: "select", options: accounts },
        ]} action={(v) => recordSupplierPayment(id, v)}><Wallet />{t("sup.record_payment")}</ActionButton>
      )}
      {!hasExpense && (
        <ActionButton size="sm" variant="outline" confirm={{ title: t("sup.create_expense"), description: "Creates one approved company expense linked to this invoice. Supplier payments are then not counted again as expenses." }}
          action={() => createExpenseFromSupplierInvoice(id)}><Receipt />{t("sup.create_expense")}</ActionButton>
      )}
      {amountPaid <= 0 && <ActionButton size="sm" variant="ghost" className="text-danger" note={{ label: t("common.reason"), required: true }} confirm={{ title: t("common.cancel") }} action={(v) => cancelSupplierInvoice(id, v.note)}><Ban />{t("common.cancel")}</ActionButton>}
    </>
  );
}
