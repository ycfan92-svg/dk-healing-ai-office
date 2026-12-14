"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { formatMoney, round2 } from "@/lib/money";
import { saveInvoice } from "./actions";

type Item = { description: string; quantity: string; unit_price: string; discount: string; tax_rate: string };
export type InvoiceFormValues = {
  customer_id: string; customer_name: string; customer_email: string; customer_phone: string; billing_address: string; customer_tin: string;
  business_unit_id: string; invoice_date: string; due_date: string; currency: string; exchange_rate: string; payment_terms: string; payment_method: string; notes: string; items: Item[];
};

export function InvoiceForm({ id, initial, customers, units, currencies, latestRates, defaults }: {
  id?: string; initial?: Partial<InvoiceFormValues>;
  customers: { id: string; full_name: string; email: string | null; phone: string | null; billing_address: string | null; tin: string | null }[];
  units: { id: string; name: string; name_zh: string | null }[]; currencies: { code: string }[]; latestRates: Record<string, { rate: number }>;
  defaults: { payment_terms: string; tax_rate: number };
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const blank: Item = { description: "", quantity: "1", unit_price: "", discount: "0", tax_rate: String(defaults.tax_rate ?? 0) };
  const [v, setV] = useState<InvoiceFormValues>({
    customer_id: "", customer_name: "", customer_email: "", customer_phone: "", billing_address: "", customer_tin: "", business_unit_id: "",
    invoice_date: today, due_date: due, currency: "MYR", exchange_rate: "1", payment_terms: defaults.payment_terms ?? "", payment_method: "", notes: "", items: [blank], ...initial,
  });
  const set = (k: keyof InvoiceFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((p) => ({ ...p, [k]: e.target.value }));
  const setItem = (i: number, k: keyof Item, val: string) => setV((p) => ({ ...p, items: p.items.map((it, j) => (j === i ? { ...it, [k]: val } : it)) }));
  const lines = useMemo(() => v.items.map((it) => {
    const net = round2((Number(it.quantity) || 0) * (Number(it.unit_price) || 0)) - (Number(it.discount) || 0);
    const tax = round2(net * (Number(it.tax_rate) || 0) / 100);
    return { gross: round2((Number(it.quantity) || 0) * (Number(it.unit_price) || 0)), discount: Number(it.discount) || 0, tax, total: net + tax };
  }), [v.items]);
  const totals = lines.reduce((a, l) => ({ gross: a.gross + l.gross, discount: a.discount + l.discount, tax: a.tax + l.tax, total: a.total + l.total }), { gross: 0, discount: 0, tax: 0, total: 0 });

  function pickCustomer(cid: string) {
    const c = customers.find((x) => x.id === cid);
    setV((p) => c ? { ...p, customer_id: c.id, customer_name: c.full_name, customer_email: c.email ?? "", customer_phone: c.phone ?? "", billing_address: c.billing_address ?? "", customer_tin: c.tin ?? "" } : { ...p, customer_id: "" });
  }
  function submit(issue: boolean) {
    start(async () => {
      const res = await saveInvoice(id ?? null, v, issue);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(t("common.saved"));
      router.push(`/sales-invoices/${res.data!.id}`);
      router.refresh();
    });
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(false); }} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={t("inv.customer")} />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Existing customer" className="sm:col-span-2">
              <Select value={v.customer_id} onChange={(e) => pickCustomer(e.target.value)}>
                <option value="">+ New customer</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}{c.email ? ` · ${c.email}` : ""}</option>)}
              </Select>
            </Field>
            <Field label={t("inv.customer")} required><Input value={v.customer_name} onChange={set("customer_name")} required /></Field>
            <Field label="Email"><Input type="email" value={v.customer_email} onChange={set("customer_email")} /></Field>
            <Field label="Phone"><Input value={v.customer_phone} onChange={set("customer_phone")} /></Field>
            <Field label="TIN" hint="Buyer TIN (for future LHDN e-Invoice)"><Input value={v.customer_tin} onChange={set("customer_tin")} /></Field>
            <Field label={t("inv.billing_address")} className="sm:col-span-2"><Textarea value={v.billing_address} onChange={set("billing_address")} rows={2} /></Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("common.details")} />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("inv.invoice_date")} required><Input type="date" value={v.invoice_date} onChange={set("invoice_date")} required /></Field>
              <Field label={t("inv.due_date")} required><Input type="date" value={v.due_date} onChange={set("due_date")} required /></Field>
              <Field label={t("common.currency")}>
                <Select value={v.currency} onChange={(e) => setV((p) => ({ ...p, currency: e.target.value, exchange_rate: e.target.value === "MYR" ? "1" : String(latestRates[e.target.value]?.rate ?? "") }))}>
                  {currencies.map((c) => <option key={c.code}>{c.code}</option>)}
                </Select>
              </Field>
              {v.currency !== "MYR" && <Field label="Rate → MYR" required><Input type="number" step="0.00000001" value={v.exchange_rate} onChange={set("exchange_rate")} required /></Field>}
            </div>
            <Field label={t("inv.business_unit")}>
              <Select value={v.business_unit_id} onChange={set("business_unit_id")}>
                <option value="">—</option>
                {units.map((u) => <option key={u.id} value={u.id}>{locale === "zh" && u.name_zh ? u.name_zh : u.name}</option>)}
              </Select>
            </Field>
            <Field label={t("inv.payment_method")}><Input value={v.payment_method} onChange={set("payment_method")} placeholder="Bank transfer / DuitNow / Card" /></Field>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title={t("inv.items")} />
        <CardBody className="space-y-3">
          <div className="hidden grid-cols-[1fr_70px_110px_100px_70px_110px_32px] gap-2 text-[11px] font-medium uppercase text-muted md:grid">
            <span>{t("common.description")}</span><span>{t("inv.qty")}</span><span>{t("inv.unit_price")}</span><span>{t("inv.discount")}</span><span>{t("inv.tax_rate")}</span><span className="text-right">{t("inv.line_total")}</span><span />
          </div>
          {v.items.map((it, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-border p-2 md:grid-cols-[1fr_70px_110px_100px_70px_110px_32px] md:border-0 md:p-0">
              <Input className="col-span-2 md:col-span-1" placeholder={t("common.description")} value={it.description} onChange={(e) => setItem(i, "description", e.target.value)} required />
              <Input type="number" step="0.001" min="0.001" value={it.quantity} onChange={(e) => setItem(i, "quantity", e.target.value)} aria-label={t("inv.qty")} />
              <Input type="number" step="0.01" min="0" value={it.unit_price} onChange={(e) => setItem(i, "unit_price", e.target.value)} aria-label={t("inv.unit_price")} required />
              <Input type="number" step="0.01" min="0" value={it.discount} onChange={(e) => setItem(i, "discount", e.target.value)} aria-label={t("inv.discount")} />
              <Input type="number" step="0.01" min="0" value={it.tax_rate} onChange={(e) => setItem(i, "tax_rate", e.target.value)} aria-label={t("inv.tax_rate")} />
              <div className="flex items-center justify-end text-sm font-medium tabular">{formatMoney(lines[i]?.total ?? 0, v.currency)}</div>
              <button type="button" className="grid place-items-center text-muted hover:text-danger" onClick={() => setV((p) => ({ ...p, items: p.items.length > 1 ? p.items.filter((_, j) => j !== i) : p.items }))} aria-label="Remove"><Trash2 className="size-4" /></button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setV((p) => ({ ...p, items: [...p.items, blank] }))}><Plus />{t("common.add")}</Button>
          <div className="ml-auto w-full max-w-xs space-y-1 pt-2 text-sm">
            <div className="flex justify-between"><span className="text-muted">{t("inv.subtotal")}</span><span className="tabular">{formatMoney(totals.gross, v.currency)}</span></div>
            <div className="flex justify-between"><span className="text-muted">{t("inv.discount")}</span><span className="tabular">-{formatMoney(totals.discount, v.currency)}</span></div>
            <div className="flex justify-between"><span className="text-muted">{t("inv.tax")}</span><span className="tabular">{formatMoney(totals.tax, v.currency)}</span></div>
            <div className="flex justify-between border-t border-border pt-1 text-base font-semibold"><span>{t("inv.total")}</span><span className="tabular">{formatMoney(totals.total, v.currency)}</span></div>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label={t("inv.payment_terms")}><Textarea value={v.payment_terms} onChange={set("payment_terms")} rows={2} /></Field>
          <Field label={t("common.notes")}><Textarea value={v.notes} onChange={set("notes")} rows={2} /></Field>
        </CardBody>
      </Card>
      <div className="flex justify-end gap-2">
        <Button type="submit" variant="outline" disabled={pending}>{t("common.save_draft")}</Button>
        <Button type="button" disabled={pending} onClick={() => submit(true)}>{t("inv.issue")}</Button>
      </div>
    </form>
  );
}
