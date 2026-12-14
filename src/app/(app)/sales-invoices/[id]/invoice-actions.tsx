"use client";
import { Copy, Mail, Ban, Send, Wallet, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { cancelInvoice, emailInvoice, issueInvoice, recordInvoicePayment, voidInvoicePayment } from "../actions";

export function InvoiceActions({ id, status, balance, paidNet, currency, payLink, defaultEmail, emailReady, accounts }: {
  id: string; status: string; balance: number; paidNet: number; currency: string; payLink: string; defaultEmail: string; emailReady: boolean; accounts: { value: string; label: string }[];
}) {
  const { t } = useT();
  const today = new Date().toISOString().slice(0, 10);
  const open = !["draft", "cancelled"].includes(status);
  return (
    <>
      {status === "draft" && <ActionButton size="sm" confirm={{ title: t("inv.issue"), description: "The invoice number is locked and the invoice can no longer be edited." }} action={() => issueInvoice(id)}><Send />{t("inv.issue")}</ActionButton>}
      {open && balance > 0 && (
        <ActionButton size="sm" extra={[
          { name: "payment_date", label: t("common.date"), type: "date", required: true, defaultValue: today },
          { name: "amount", label: `${t("common.amount")} (${currency})`, type: "number", required: true, defaultValue: balance.toFixed(2) },
          { name: "method", label: t("inv.payment_method"), defaultValue: "Bank transfer" },
          { name: "reference", label: t("common.reference") },
          { name: "account_id", label: "Deposited to account", type: "select", options: accounts },
          { name: "gateway_fee", label: `${t("rev.gateway_fee")} (MYR)`, type: "number", defaultValue: "0" },
        ]} action={(v) => recordInvoicePayment(id, "payment", v)}><Wallet />{t("inv.record_payment")}</ActionButton>
      )}
      {open && paidNet > 0 && (
        <ActionButton size="sm" variant="outline" extra={[
          { name: "payment_date", label: t("common.date"), type: "date", required: true, defaultValue: today },
          { name: "amount", label: `${t("common.amount")} (${currency})`, type: "number", required: true, defaultValue: paidNet.toFixed(2) },
          { name: "method", label: t("inv.payment_method") }, { name: "reference", label: t("common.reference") },
          { name: "account_id", label: "Refunded from account", type: "select", options: accounts },
        ]} note={{ label: t("common.reason") }} action={(v) => recordInvoicePayment(id, "refund", { ...v, notes: v.note })}><Undo2 />{t("inv.refund")}</ActionButton>
      )}
      {open && <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(payLink); toast.success("Link copied"); }}><Copy />{t("inv.share")}</Button>}
      {open && (
        <ActionButton size="sm" variant="outline" disabled={!emailReady} title={emailReady ? undefined : "Email not configured"}
          extra={[{ name: "to", label: "To", required: true, defaultValue: defaultEmail }]} note={{ label: t("common.notes") }}
          confirm={{ title: t("inv.email"), description: "The PDF invoice and a payment link will be emailed. Please confirm the recipient." }}
          action={(v) => emailInvoice(id, v.to, v.note ?? "")} successMessage="Email sent"><Mail />{t("inv.email")}</ActionButton>
      )}
      {status !== "cancelled" && paidNet <= 0 && (
        <ActionButton size="sm" variant="ghost" className="text-danger" confirm={{ title: t("inv.cancel"), description: "Cancelled invoices are kept for audit and cannot be reopened." }}
          note={{ label: t("common.reason"), required: true }} action={(v) => cancelInvoice(id, v.note)}><Ban />{t("inv.cancel")}</ActionButton>
      )}
    </>
  );
}

export function PaymentVoid({ paymentId, invoiceId }: { paymentId: string; invoiceId: string }) {
  const { t } = useT();
  return (
    <ActionButton size="sm" variant="ghost" className="text-danger" confirm={{ title: `${t("common.void")}?`, description: "The payment and its revenue record are marked void and kept for audit." }}
      note={{ label: t("common.reason"), required: true }} action={(v) => voidInvoicePayment(paymentId, invoiceId, v.note)}>{t("common.void")}</ActionButton>
  );
}
