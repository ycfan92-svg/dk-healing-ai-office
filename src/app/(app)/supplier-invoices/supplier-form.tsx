"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { uploadAttachment } from "@/lib/upload-client";
import { saveSupplierInvoice } from "./actions";

export function SupplierForm({ id, initial, categories, currencies, latestRates }: {
  id?: string; initial?: Record<string, string>; categories: { id: string; name: string }[]; currencies: { code: string }[]; latestRates: Record<string, { rate: number }>;
}) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [files, setFiles] = useState<File[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  const [v, setV] = useState<Record<string, string>>({
    supplier_name: "", supplier_invoice_number: "", supplier_tin: "", invoice_date: new Date().toISOString().slice(0, 10), due_date: "", category_id: "",
    description: "", currency: "MYR", exchange_rate: "1", total_amount: "", tax_amount: "0", ...initial,
  });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((p) => ({ ...p, [k]: e.target.value }));
  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      try {
        const ids: string[] = [];
        for (const f of files) ids.push((await uploadAttachment(f, { kind: "invoice" })).id);
        const res = await saveSupplierInvoice(id ?? null, v, ids);
        if (!res.ok) { toast.error(res.error); return; }
        toast.success(t("common.saved"));
        router.push(`/supplier-invoices/${res.data!.id}`);
        router.refresh();
      } catch (err) { toast.error((err as Error).message); }
    });
  }
  return (
    <form onSubmit={submit}>
      <Card>
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label={t("sup.supplier")} required><Input value={v.supplier_name} onChange={set("supplier_name")} required /></Field>
          <Field label={t("sup.invoice_no")} required><Input value={v.supplier_invoice_number} onChange={set("supplier_invoice_number")} required /></Field>
          <Field label="Supplier TIN"><Input value={v.supplier_tin} onChange={set("supplier_tin")} /></Field>
          <Field label={t("inv.invoice_date")} required><Input type="date" value={v.invoice_date} onChange={set("invoice_date")} required /></Field>
          <Field label={t("inv.due_date")}><Input type="date" value={v.due_date} onChange={set("due_date")} /></Field>
          <Field label={t("common.category")}>
            <Select value={v.category_id} onChange={set("category_id")}><option value="">—</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
          <Field label={t("common.currency")}>
            <Select value={v.currency} onChange={(e) => setV((p) => ({ ...p, currency: e.target.value, exchange_rate: e.target.value === "MYR" ? "1" : String(latestRates[e.target.value]?.rate ?? "") }))}>
              {currencies.map((c) => <option key={c.code}>{c.code}</option>)}
            </Select>
          </Field>
          {v.currency !== "MYR" && <Field label="Rate → MYR" required><Input type="number" step="0.00000001" value={v.exchange_rate} onChange={set("exchange_rate")} required /></Field>}
          <Field label={t("inv.total")} required><Input type="number" step="0.01" min="0" value={v.total_amount} onChange={set("total_amount")} required /></Field>
          <Field label={t("exp.tax_amount")}><Input type="number" step="0.01" min="0" value={v.tax_amount} onChange={set("tax_amount")} /></Field>
          <Field label={t("common.description")} className="sm:col-span-2 lg:col-span-3"><Textarea value={v.description} onChange={set("description")} rows={2} /></Field>
          {!id && (
            <div className="sm:col-span-2 lg:col-span-3">
              <input ref={ref} type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => setFiles((p) => [...p, ...Array.from(e.target.files ?? [])])} />
              {files.map((f, i) => <div key={i} className="mb-1 flex items-center gap-2 text-sm"><Paperclip className="size-4 text-muted" />{f.name}<button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))}><X className="size-3" /></button></div>)}
              <Button type="button" variant="outline" size="sm" onClick={() => ref.current?.click()}><Paperclip />{t("common.upload")}</Button>
            </div>
          )}
        </CardBody>
      </Card>
      <div className="mt-4 flex justify-end"><Button type="submit" disabled={pending}>{t("common.save")}</Button></div>
    </form>
  );
}
