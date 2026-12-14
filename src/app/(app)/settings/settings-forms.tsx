"use client";
import { myDateIso } from "@/lib/utils";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SimpleForm } from "@/components/simple-form";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/lib/i18n/client";
import { addRate, saveCategory, saveUnit, updateCompany, updateProfile, uploadCompanyAsset } from "./actions";

export function ProfileForm({ initial }: { initial: Record<string, string> }) {
  const { t } = useT();
  return <SimpleForm initial={initial} action={updateProfile} fields={[
    { name: "full_name", label: t("cust.name"), required: true }, { name: "phone", label: t("cust.phone") },
    { name: "department", label: t("users.department") }, { name: "position", label: t("settings.position") },
    { name: "bank_name", label: t("settings.bank_name"), hint: t("settings.bank_hint") }, { name: "bank_account_name", label: t("settings.bank_account_name") },
    { name: "bank_account_number", label: t("settings.bank_account_number") },
  ]} />;
}

export function CompanyForm({ initial }: { initial: Record<string, string> }) {
  const { t } = useT();
  const yn = [{ value: "no", label: t("common.no") }, { value: "yes", label: t("common.yes") }];
  return <SimpleForm initial={initial} action={updateCompany} fields={[
    { name: "legal_name", label: t("co.legal_name"), required: true }, { name: "trading_name", label: t("co.trading_name") },
    { name: "entity_type", label: t("co.entity_type"), type: "select", required: true, options: ["sdn_bhd", "sole_proprietorship", "partnership", "llp", "other"].map((v) => ({ value: v, label: t(`co.entity.${v}`) })) },
    { name: "registration_number", label: t("co.ssm") }, { name: "old_registration_number", label: t("co.ssm_old") }, { name: "tin", label: "TIN (LHDN)" },
    { name: "sst_registered", label: t("co.sst_registered"), type: "select", required: true, options: yn }, { name: "sst_number", label: t("co.sst_number") },
    { name: "msic_code", label: "MSIC", hint: t("co.msic_hint") }, { name: "business_activity_description", label: t("co.activity") },
    { name: "address_line1", label: t("co.address1"), wide: true }, { name: "address_line2", label: t("co.address2"), wide: true },
    { name: "postcode", label: t("co.postcode") }, { name: "city", label: t("co.city") }, { name: "state", label: t("co.state") }, { name: "country", label: t("cust.country"), required: true },
    { name: "phone", label: t("cust.phone") }, { name: "email", label: "Email", type: "email" }, { name: "website", label: t("co.website") },
    { name: "financial_year_start_month", label: t("co.fy_start"), type: "select", required: true, options: Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })) },
    { name: "bank_name", label: t("settings.bank_name") }, { name: "bank_account_name", label: t("settings.bank_account_name") }, { name: "bank_account_number", label: t("settings.bank_account_number") }, { name: "bank_swift", label: "SWIFT" },
    { name: "invoice_payment_terms", label: t("co.payment_terms"), wide: true }, { name: "invoice_notes", label: t("co.invoice_notes"), type: "textarea", wide: true },
    { name: "invoice_footer", label: t("co.invoice_footer"), required: true, wide: true }, { name: "default_tax_rate", label: t("co.default_tax"), type: "number" },
    { name: "accountant_full_access", label: t("co.accountant_full"), type: "select", required: true, options: yn, hint: t("co.accountant_full_hint") },
  ]} />;
}

export function AssetUpload({ kind, current }: { kind: "logo" | "qr"; current: string | null }) {
  const { t } = useT();
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader title={kind === "logo" ? t("co.logo") : t("co.qr")} description={kind === "logo" ? t("co.logo_desc") : t("co.qr_desc")} />
      <CardBody className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {kind === "logo" && current && <img src={`/api/public/logo?v=${encodeURIComponent(current)}`} alt="" className="size-12 rounded-lg border border-border object-contain" />}
        <span className="text-sm text-muted">{current ? t("co.uploaded") : t("co.not_uploaded")}</span>
        <input ref={ref} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const fd = new FormData();
          fd.append("file", f);
          start(async () => {
            const r = await uploadCompanyAsset(kind, fd);
            if (!r.ok) return void toast.error(r.error);
            toast.success(t("common.saved"));
            router.refresh();
          });
        }} />
        <Button size="sm" variant="outline" className="ml-auto" disabled={pending} onClick={() => ref.current?.click()}>{pending ? t("common.loading") : t("common.upload")}</Button>
      </CardBody>
    </Card>
  );
}

export function CategoryButton({ id, label, initial }: { id?: string; label: string; initial?: Record<string, string> }) {
  const { t } = useT();
  return <ActionButton size="sm" variant={id ? "ghost" : "default"} confirm={{ title: label }}
    extra={[
      { name: "name", label: t("common.name"), required: true, defaultValue: initial?.name }, { name: "name_zh", label: "中文", defaultValue: initial?.name_zh },
      { name: "account_code", label: t("acc.accounting_code"), defaultValue: initial?.account_code }, { name: "sort_order", label: t("settings.sort"), type: "number", defaultValue: initial?.sort_order ?? "100" },
      { name: "is_active", label: t("users.active"), type: "select", required: true, defaultValue: initial?.is_active ?? "yes", options: [{ value: "yes", label: t("common.yes") }, { value: "no", label: t("common.no") }] },
    ]}
    action={(v) => saveCategory(id ?? null, v)}>{label}</ActionButton>;
}

export function UnitButton({ id, label, initial }: { id?: string; label: string; initial?: Record<string, string> }) {
  const { t } = useT();
  return <ActionButton size="sm" variant={id ? "ghost" : "default"} confirm={{ title: label }}
    extra={[
      { name: "name", label: t("common.name"), required: true, defaultValue: initial?.name }, { name: "name_zh", label: "中文", defaultValue: initial?.name_zh },
      { name: "is_active", label: t("users.active"), type: "select", required: true, defaultValue: initial?.is_active ?? "yes", options: [{ value: "yes", label: t("common.yes") }, { value: "no", label: t("common.no") }] },
    ]}
    action={(v) => saveUnit(id ?? null, v)}>{label}</ActionButton>;
}

export function RateButton({ currencies }: { currencies: { value: string; label: string }[] }) {
  const { t } = useT();
  return <ActionButton size="sm" confirm={{ title: t("settings.add_rate"), description: t("settings.rates_desc") }}
    extra={[
      { name: "currency", label: t("common.currency"), type: "select", required: true, options: currencies },
      { name: "rate_to_myr", label: t("settings.rate_to_myr"), type: "number", required: true },
      { name: "effective_date", label: t("settings.effective"), type: "date", required: true, defaultValue: myDateIso() },
      { name: "source", label: t("settings.source"), defaultValue: "Bank Negara Malaysia" },
    ]}
    action={(v) => addRate(v)}>{t("settings.add_rate")}</ActionButton>;
}

export function PasswordForm() {
  const { t } = useT();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      if (pw.length < 10) return void toast.error(t("settings.pw_short"));
      if (pw !== pw2) return void toast.error(t("settings.pw_mismatch"));
      setBusy(true);
      const { error } = await createClient().auth.updateUser({ password: pw });
      setBusy(false);
      if (error) return void toast.error(error.message);
      setPw(""); setPw2("");
      toast.success(t("common.saved"));
    }}>
      <Field label={t("settings.new_password")}><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Field label={t("settings.confirm_password")}><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
      <Button type="submit" disabled={busy}>{t("settings.change_password")}</Button>
    </form>
  );
}
