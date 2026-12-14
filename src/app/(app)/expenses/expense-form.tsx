"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useT } from "@/lib/i18n/client";
import { formatMoney, toMyr } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/validation";
import { uploadAttachment } from "@/lib/upload-client";
import { enhanceReceiptImage } from "@/lib/image-enhance";
import { titleCase } from "@/lib/utils";
import { createExpense, updateExpense, correctExpense, type Duplicate } from "./actions";
import { confirmScan } from "../scanner/actions";

export type ExpenseFormValues = {
  transaction_date: string; vendor_name: string; category_id: string; description: string; currency: string; original_amount: string;
  exchange_rate: string; tax_amount: string; receipt_number: string; invoice_number: string; payment_method: string; funding_source: "company" | "personal";
  paid_by: string; payment_account_id: string; related_project: string;
};

type Ref = {
  categories: { id: string; name: string; name_zh: string | null; is_active: boolean }[];
  currencies: { code: string; name: string }[];
  latestRates: Record<string, { rate: number; date: string }>;
  people: { id: string; full_name: string; is_director: boolean }[];
  accounts: { id: string; name: string; currency: string }[];
};

export function ExpenseForm({
  mode, id, initial, refData, isFinance, userId, uncertain = [], scanId,
}: { mode: "create" | "edit" | "correct"; id?: string; initial?: Partial<ExpenseFormValues>; refData: Ref; isFinance: boolean; userId: string; uncertain?: string[]; scanId?: string }) {
  const { t, locale } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [v, setV] = useState<ExpenseFormValues>({
    transaction_date: new Date().toISOString().slice(0, 10), vendor_name: "", category_id: "", description: "", currency: "MYR", original_amount: "",
    exchange_rate: "1", tax_amount: "0", receipt_number: "", invoice_number: "", payment_method: "", funding_source: isFinance ? "company" : "personal",
    paid_by: userId, payment_account_id: "", related_project: "", ...initial,
  });
  const [files, setFiles] = useState<File[]>([]);
  const [dups, setDups] = useState<Duplicate[] | null>(null);
  const [reason, setReason] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const uploaded = useRef<Map<File, string>>(new Map());
  const set = (k: keyof ExpenseFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((p) => ({ ...p, [k]: e.target.value }));
  const myr = useMemo(() => toMyr(Number(v.original_amount) || 0, Number(v.exchange_rate) || 0, v.currency), [v.original_amount, v.exchange_rate, v.currency]);
  const flag = (k: string) => (uncertain.includes(k) ? "border-warning ring-2 ring-warning/20" : "");

  function onCurrency(e: React.ChangeEvent<HTMLSelectElement>) {
    const c = e.target.value;
    const r = c === "MYR" ? 1 : refData.latestRates[c]?.rate;
    setV((p) => ({ ...p, currency: c, exchange_rate: r ? String(r) : c === "MYR" ? "1" : "" }));
  }

  function submit(opts: { draft?: boolean; confirmDuplicate?: boolean }) {
    start(async () => {
      const payload = {
        ...v, payment_method: v.payment_method || null, save_as_draft: !!opts.draft, confirm_duplicate: !!opts.confirmDuplicate,
        original_amount: v.original_amount, exchange_rate: v.currency === "MYR" ? "1" : v.exchange_rate,
      };
      try {
        if (mode === "create" && scanId) {
          const res = await confirmScan(scanId, payload);
          if (!res.ok) return void toast.error(res.error);
          if (res.data?.duplicates?.length) { setDups(res.data.duplicates); return; }
          toast.success(t("common.saved"));
          router.push(`/expenses/${res.data!.id}`);
        } else if (mode === "create") {
          for (const f of files) {
            if (uploaded.current.has(f)) continue; // already uploaded on a previous attempt
            const processed = await enhanceReceiptImage(f);
            const att = await uploadAttachment(f, { kind: "receipt", processed });
            uploaded.current.set(f, att.id);
          }
          const ids = files.map((f) => uploaded.current.get(f)!).filter(Boolean);
          const res = await createExpense(payload, ids);
          if (!res.ok) return void toast.error(res.error);
          if (res.data?.duplicates?.length) { setDups(res.data.duplicates); return; }
          toast.success(t("common.saved"));
          router.push(`/expenses/${res.data!.id}`);
        } else if (mode === "edit") {
          const res = await updateExpense(id!, payload);
          if (!res.ok) return void toast.error(res.error);
          if (res.data?.duplicates?.length) { setDups(res.data.duplicates); return; }
          toast.success(t("common.saved"));
          router.push(`/expenses/${id}`);
        } else {
          if (!reason.trim()) return void toast.error(t("common.reason"));
          const res = await correctExpense(id!, payload, reason);
          if (!res.ok) return void toast.error(res.error);
          toast.success(t("common.saved"));
          router.push(`/expenses/${res.data!.id}`);
        }
        router.refresh();
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit({}); }} className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title={t("common.details")} />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label={t("exp.transaction_date")} required><Input type="date" value={v.transaction_date} onChange={set("transaction_date")} required className={flag("transaction_date")} /></Field>
          <Field label={t("exp.vendor")} required><Input value={v.vendor_name} onChange={set("vendor_name")} required maxLength={200} className={flag("vendor_name")} /></Field>
          <Field label={t("exp.category")} required>
            <Select value={v.category_id} onChange={set("category_id")} required className={flag("category_id")}>
              <option value="">—</option>
              {refData.categories.filter((c) => c.is_active || c.id === v.category_id).map((c) => <option key={c.id} value={c.id}>{locale === "zh" && c.name_zh ? `${c.name_zh} · ${c.name}` : c.name}</option>)}
            </Select>
          </Field>
          <Field label={t("exp.project")}><Input value={v.related_project} onChange={set("related_project")} /></Field>
          <Field label={t("exp.purpose")} className="sm:col-span-2"><Textarea value={v.description} onChange={set("description")} rows={2} className={flag("description")} /></Field>
          <Field label={t("exp.original_currency")} required>
            <Select value={v.currency} onChange={onCurrency} className={flag("currency")}>{refData.currencies.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</Select>
          </Field>
          <Field label={t("exp.original_amount")} required><Input type="number" step="0.01" min="0" inputMode="decimal" value={v.original_amount} onChange={set("original_amount")} required className={`tabular ${flag("original_amount")}`} /></Field>
          {v.currency !== "MYR" && (
            <Field label={t("exp.exchange_rate")} required hint={refData.latestRates[v.currency] ? `Latest saved rate: ${refData.latestRates[v.currency].rate} (${refData.latestRates[v.currency].date})` : "No saved rate — enter the rate used by your bank/card"}>
              <Input type="number" step="0.00000001" min="0" value={v.exchange_rate} onChange={set("exchange_rate")} required className="tabular" />
            </Field>
          )}
          <Field label={t("exp.amount_myr")}><div className="flex h-9 items-center rounded-lg bg-surface-2 px-3 text-sm font-medium tabular">{formatMoney(myr)}</div></Field>
          <Field label={t("exp.tax_amount")} hint={v.currency}><Input type="number" step="0.01" min="0" value={v.tax_amount} onChange={set("tax_amount")} className={`tabular ${flag("tax_amount")}`} /></Field>
          <Field label={t("exp.receipt_no")}><Input value={v.receipt_number} onChange={set("receipt_number")} className={flag("receipt_number")} /></Field>
          <Field label={t("exp.invoice_no")}><Input value={v.invoice_number} onChange={set("invoice_number")} className={flag("invoice_number")} /></Field>
        </CardBody>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader title={t("exp.funding")} />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(["company", "personal"] as const).map((f) => (
                <button type="button" key={f} onClick={() => setV((p) => ({ ...p, funding_source: f }))}
                  className={`rounded-lg border px-3 py-2 text-left text-xs ${v.funding_source === f ? "border-gold bg-gold-soft" : "border-border"}`}>
                  {t(`exp.funding.${f}`)}
                </button>
              ))}
            </div>
            <Field label={t("exp.payment_method")}>
              <Select value={v.payment_method} onChange={set("payment_method")} className={flag("payment_method")}>
                <option value="">—</option>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}
              </Select>
            </Field>
            {isFinance && (
              <Field label={t("exp.paid_by")}>
                <Select value={v.paid_by} onChange={set("paid_by")}>
                  {v.funding_source === "company" && <option value="">Company</option>}
                  {refData.people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.is_director ? " (Director)" : ""}</option>)}
                </Select>
              </Field>
            )}
            {isFinance && v.funding_source === "company" && (
              <Field label={t("exp.payment_account")} hint="Posts a money-out transaction to Bank & Cash">
                <Select value={v.payment_account_id} onChange={set("payment_account_id")}>
                  <option value="">—</option>
                  {refData.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
                </Select>
              </Field>
            )}
            {v.funding_source === "personal" && <p className="rounded-lg bg-info-soft px-3 py-2 text-xs text-info">{t("clm.advance_note")}</p>}
          </CardBody>
        </Card>

        {mode === "create" && !scanId && (
          <Card>
            <CardHeader title={t("exp.receipt")} />
            <CardBody className="space-y-2">
              <input ref={fileInput} type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => setFiles((p) => [...p, ...Array.from(e.target.files ?? [])])} />
              {files.map((f, i) => (
                <div key={i} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                  <Paperclip className="size-4 text-muted" /><span className="flex-1 truncate">{f.name}</span>
                  <button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))}><X className="size-4 text-muted" /></button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}><Paperclip />{t("common.upload")}</Button>
            </CardBody>
          </Card>
        )}

        {mode === "correct" && (
          <Card><CardBody><Field label={t("common.reason")} required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field></CardBody></Card>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending} className="flex-1">{pending ? t("common.loading") : mode === "correct" ? t("exp.correction") : scanId ? t("scan.confirm") : t("common.save")}</Button>
          {mode === "create" && !scanId && <Button type="button" variant="outline" disabled={pending} onClick={() => submit({ draft: true })}>{t("common.save_draft")}</Button>}
        </div>
      </div>

      <Dialog open={!!dups} onOpenChange={(o) => !o && setDups(null)}>
        <DialogContent title={t("exp.duplicate_warning")} description="These existing records look similar. Please check before saving.">
          <ul className="space-y-2">
            {dups?.map((d) => (
              <li key={d.expense_id} className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft/40 px-3 py-2 text-sm">
                <AlertTriangle className="mt-0.5 size-4 text-warning" />
                <div>
                  <a href={`/expenses/${d.expense_id}`} target="_blank" rel="noreferrer" className="font-medium underline">{d.ref_no}</a> · {d.vendor_name} · {d.transaction_date} · {formatMoney(d.original_amount, d.currency)}
                  <p className="text-xs text-muted">{d.reasons.map(titleCase).join(", ")}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDups(null)}>{t("common.cancel")}</Button>
            <Button onClick={() => { setDups(null); submit({ confirmDuplicate: true }); }}>Save anyway</Button>
          </div>
        </DialogContent>
      </Dialog>
    </form>
  );
}
