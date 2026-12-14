"use client";
import { ActionButton } from "@/components/action-button";
import { useT } from "@/lib/i18n/client";
import { titleCase } from "@/lib/utils";
import { createIncome, voidIncome } from "./actions";

type Opt = { value: string; label: string };
const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

export function AddIncome({ units, currencies, accounts, rates }: { units: Opt[]; currencies: Opt[]; accounts: Opt[]; rates: Record<string, number> }) {
  const { t } = useT();
  return (
    <ActionButton size="sm" confirm={{ title: t("rev.add"), description: t("rev.add_desc") }}
      extra={[
        { name: "income_date", label: t("common.date"), type: "date", required: true, defaultValue: today() },
        { name: "description", label: t("common.description"), required: true },
        { name: "business_unit_id", label: t("rev.unit"), type: "select", options: units },
        { name: "customer_name", label: t("rev.customer") },
        { name: "currency", label: t("common.currency"), type: "select", required: true, options: currencies, defaultValue: "MYR" },
        { name: "amount", label: t("common.amount"), type: "number", required: true },
        { name: "exchange_rate", label: t("exp.exchange_rate"), type: "number", defaultValue: "1" },
        { name: "gateway_fee", label: t("rev.fees"), type: "number", defaultValue: "0" },
        { name: "payment_method", label: t("exp.payment_method"), type: "select", options: ["bank_transfer", "online_banking", "ewallet", "cash", "credit_card", "stripe", "paypal", "other"].map((v) => ({ value: v, label: titleCase(v) })) },
        { name: "payment_reference", label: t("common.reference") },
        { name: "order_reference", label: t("rev.order_ref") },
        { name: "deposit_account_id", label: t("rev.deposit_account"), type: "select", options: accounts },
      ]}
      action={(v) => createIncome({ ...v, exchange_rate: v.currency === "MYR" ? "1" : v.exchange_rate && v.exchange_rate !== "1" ? v.exchange_rate : String(rates[v.currency] ?? v.exchange_rate) })}>
      {t("rev.add")}
    </ActionButton>
  );
}

export function VoidIncome({ id }: { id: string }) {
  const { t } = useT();
  return (
    <ActionButton size="sm" variant="ghost" confirm={{ title: t("rev.void"), description: t("rev.void_desc") }} note={{ label: t("common.reason"), required: true }} action={(v) => voidIncome(id, v.note)}>
      {t("common.void")}
    </ActionButton>
  );
}
