"use client";
import { ActionButton } from "@/components/action-button";
import { useT } from "@/lib/i18n/client";
import { saveCustomer, setCustomerActive } from "./actions";

type C = Partial<Record<"full_name" | "company_name" | "email" | "phone" | "country" | "preferred_language" | "billing_address" | "tin" | "membership_status" | "referral_code" | "remarks", string | null>>;

export function CustomerForm({ id, c, label }: { id?: string; c?: C; label: string }) {
  const { t } = useT();
  const f = (name: keyof C, lbl: string, required = false) => ({ name, label: lbl, required, defaultValue: c?.[name] ?? "" });
  return (
    <ActionButton size="sm" variant={id ? "outline" : "default"} confirm={{ title: label }}
      extra={[
        f("full_name", t("cust.name"), true), f("company_name", t("cust.company")), f("email", "Email"), f("phone", t("cust.phone")),
        f("country", t("cust.country")),
        { name: "preferred_language", label: t("common.language"), type: "select", defaultValue: c?.preferred_language ?? "", options: [{ value: "zh", label: "中文" }, { value: "en", label: "English" }, { value: "ms", label: "Bahasa Melayu" }] },
        f("billing_address", t("inv.billing_address")), f("tin", "TIN"), f("membership_status", t("cust.membership")), f("referral_code", t("cust.referral")), f("remarks", t("common.notes")),
      ]}
      action={(v) => saveCustomer(id ?? null, v)}>
      {label}
    </ActionButton>
  );
}

export function CustomerToggle({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return <ActionButton size="sm" variant="ghost" confirm={{ title: active ? t("bank.deactivate") : t("bank.activate") }} action={() => setCustomerActive(id, !active)}>{active ? t("bank.deactivate") : t("bank.activate")}</ActionButton>;
}
