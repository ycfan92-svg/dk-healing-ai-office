"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { endOfMonth, format, parseISO } from "date-fns";
import { AlertTriangle, CheckCircle2, Copy } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { formatMoney } from "@/lib/money";
import { cn, formatDate } from "@/lib/utils";
import { createAndSendSubmission, previewSubmission, type Preview } from "../send-actions";

type ItemType = "expense" | "claim" | "sales_invoice" | "supplier_invoice";
export type Selectable = { type: ItemType; id: string; ref: string; date: string; party: string; amount: number };
type Method = "portal" | "email" | "secure_link" | "zip";

export function SendWizard({ accountants, selectable, emailReady, defaultMonth }: {
  accountants: { id: string; full_name: string; email: string }[]; selectable: Selectable[]; emailReady: boolean; defaultMonth: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [step, setStep] = useState(1);
  const [scopeType, setScopeType] = useState<"month" | "range" | "selection">("month");
  const [month, setMonth] = useState(defaultMonth);
  const [from, setFrom] = useState(`${defaultMonth}-01`);
  const [to, setTo] = useState(format(endOfMonth(parseISO(`${defaultMonth}-01`)), "yyyy-MM-dd"));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filterType, setFilterType] = useState<ItemType | "">("");
  const [recipients, setRecipients] = useState<Set<string>>(new Set(accountants.map((a) => a.id)));
  const [extraEmails, setExtraEmails] = useState("");
  const [methods, setMethods] = useState<Set<Method>>(new Set(["portal", "zip"]));
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<{ id: string; link?: string; emailed: number; warning?: string } | null>(null);

  const period = useMemo(() => {
    if (scopeType === "month") {
      const d = parseISO(`${month}-01`);
      return { from: format(d, "yyyy-MM-dd"), to: format(endOfMonth(d), "yyyy-MM-dd") };
    }
    return { from, to };
  }, [scopeType, month, from, to]);
  const defaultTitle = scopeType === "month" ? `${format(parseISO(`${month}-01`), "MMMM yyyy")} accounting package` : scopeType === "range" ? `Accounting package ${from} – ${to}` : `Selected records (${selected.size})`;
  const scope = () => ({
    scopeType, from: scopeType === "selection" ? undefined : period.from, to: scopeType === "selection" ? undefined : period.to,
    selection: scopeType === "selection" ? selectable.filter((s) => selected.has(s.type + ":" + s.id)).map((s) => ({ type: s.type, id: s.id })) : undefined,
  });
  const emails = extraEmails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);

  function toggle<T>(set: Set<T>, v: T, fn: (s: Set<T>) => void) {
    const n = new Set(set);
    if (n.has(v)) n.delete(v); else n.add(v);
    fn(n);
  }

  function goPreview() {
    if (!recipients.size && !emails.length) return void toast.error(t("acc.err_recipients"));
    if (!methods.size) return void toast.error(t("acc.err_methods"));
    start(async () => {
      const res = await previewSubmission(scope());
      if (!res.ok) return void toast.error(res.error);
      setPreview(res.data ?? null);
      setStep(3);
    });
  }

  function send() {
    start(async () => {
      const res = await createAndSendSubmission({ ...scope(), title: title.trim() || defaultTitle, recipientIds: [...recipients], extraEmails: emails, methods: [...methods], message, confirmed: true });
      if (!res.ok) return void toast.error(res.error);
      setResult(res.data ?? null);
      setStep(4);
      toast.success(t("acc.sent_ok"));
      router.refresh();
    });
  }

  const stepper = (
    <ol className="mb-4 flex gap-2 text-xs">
      {[t("acc.scope"), t("acc.recipients"), t("acc.preview"), t("acc.done")].map((l, i) => (
        <li key={l} className={cn("flex-1 rounded-full border px-3 py-1 text-center", step === i + 1 ? "border-gold bg-gold/10 font-medium" : step > i + 1 ? "border-border text-foreground" : "border-border text-muted")}>{i + 1}. {l}</li>
      ))}
    </ol>
  );

  if (step === 4 && result) {
    return (
      <div>
        {stepper}
        <Card>
          <CardBody className="space-y-3 text-sm">
            <p className="flex items-center gap-2 text-base font-medium"><CheckCircle2 className="size-5 text-success" />{t("acc.sent_ok")}</p>
            {result.emailed > 0 && <p>{t("acc.emailed", { n: result.emailed })}</p>}
            {result.warning && <p className="flex items-start gap-2 text-warning"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{result.warning}</p>}
            {result.link && (
              <div className="space-y-1">
                <p className="text-muted">{t("acc.method.secure_link")}</p>
                <div className="flex gap-2">
                  <Input readOnly value={result.link} className="font-mono text-xs" />
                  <Button variant="outline" size="sm" onClick={() => { navigator.clipboard.writeText(result.link!); toast.success(t("common.copied")); }}><Copy /></Button>
                </div>
              </div>
            )}
            <Button asChild size="sm"><Link href={`/accountant/submissions/${result.id}`}>{t("acc.open_package")}</Link></Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {stepper}
      {step === 1 && (
        <Card>
          <CardHeader title={t("acc.scope")} />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(["month", "range", "selection"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setScopeType(k)} className={cn("rounded-xl border p-3 text-sm", scopeType === k ? "border-gold bg-gold/10 font-medium" : "border-border hover:bg-surface-2")}>{t(`acc.scope.${k}`)}</button>
              ))}
            </div>
            {scopeType === "month" && <Field label={t("acc.month")}><Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>}
            {scopeType === "range" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("common.from")}><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
                <Field label={t("common.to")}><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
              </div>
            )}
            {scopeType !== "selection" && <p className="text-xs text-muted">{t("acc.scope_hint")}</p>}
            {scopeType === "selection" && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1">
                  {(["", "expense", "claim", "sales_invoice", "supplier_invoice"] as const).map((k) => (
                    <button key={k} type="button" onClick={() => setFilterType(k)} className={cn("rounded-full border px-3 py-1 text-xs", filterType === k ? "border-gold bg-gold/10" : "border-border")}>{k ? t(`acc.type.${k}`) : t("common.all")}</button>
                  ))}
                  <span className="ml-auto text-xs text-muted">{t("acc.selected", { n: selected.size })}</span>
                </div>
                <div className="max-h-96 divide-y divide-border overflow-y-auto rounded-xl border border-border">
                  {selectable.filter((s) => !filterType || s.type === filterType).length === 0 && <p className="p-4 text-sm text-muted">{t("acc.nothing_unsent")}</p>}
                  {selectable.filter((s) => !filterType || s.type === filterType).map((s) => {
                    const key = s.type + ":" + s.id;
                    return (
                      <label key={key} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-surface-2">
                        <input type="checkbox" checked={selected.has(key)} onChange={() => toggle(selected, key, setSelected)} />
                        <span className="w-28 shrink-0 font-mono text-xs">{s.ref}</span>
                        <span className="hidden w-24 shrink-0 text-xs text-muted sm:block">{formatDate(s.date)}</span>
                        <span className="min-w-0 flex-1 truncate">{s.party}</span>
                        <span className="shrink-0 text-xs text-muted">{t(`acc.type.${s.type}`)}</span>
                        <span className="w-24 shrink-0 text-right">{formatMoney(s.amount)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex justify-end"><Button onClick={() => (scopeType === "selection" && !selected.size ? toast.error(t("acc.err_select")) : setStep(2))}>{t("common.next")}</Button></div>
          </CardBody>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader title={t("acc.recipients")} />
          <CardBody className="space-y-4">
            {accountants.length === 0 ? (
              <p className="rounded-lg bg-surface-2 p-3 text-sm text-muted">{t("acc.no_accountants")} <Link href="/users" className="text-gold underline">{t("nav.users")}</Link></p>
            ) : (
              <div className="space-y-1">
                {accountants.map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={recipients.has(a.id)} onChange={() => toggle(recipients, a.id, setRecipients)} />
                    {a.full_name} <span className="text-muted">{a.email}</span>
                  </label>
                ))}
              </div>
            )}
            <Field label={t("acc.extra_emails")} hint={t("acc.extra_emails_hint")}><Input value={extraEmails} onChange={(e) => setExtraEmails(e.target.value)} placeholder="accountant@firm.com.my" /></Field>
            <div>
              <p className="mb-2 text-sm font-medium">{t("acc.methods")}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["portal", "email", "secure_link", "zip"] as const).map((m) => (
                  <label key={m} className={cn("flex items-start gap-2 rounded-xl border p-3 text-sm", methods.has(m) ? "border-gold bg-gold/5" : "border-border")}>
                    <input type="checkbox" className="mt-0.5" checked={methods.has(m)} onChange={() => toggle(methods, m, setMethods)} />
                    <span>{t(`acc.method.${m}`)}{m === "email" && !emailReady && <span className="block text-xs text-warning">{t("acc.email_not_configured")}</span>}</span>
                  </label>
                ))}
              </div>
            </div>
            <Field label={t("acc.package_title")}><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={defaultTitle} /></Field>
            <Field label={t("acc.message")}><Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t("acc.message_ph")} /></Field>
            <div className="flex justify-between"><Button variant="outline" onClick={() => setStep(1)}>{t("common.back")}</Button><Button disabled={pending} onClick={goPreview}>{pending ? t("common.loading") : t("acc.preview")}</Button></div>
          </CardBody>
        </Card>
      )}

      {step === 3 && preview && (
        <Card>
          <CardHeader title={t("acc.preview")} description={title.trim() || defaultTitle} />
          <CardBody className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(["expense", "claim", "sales_invoice", "supplier_invoice", "income", "bank_transaction"] as const).map((k) => (
                <div key={k} className="rounded-xl bg-surface-2 p-3"><p className="text-xs text-muted">{t(`acc.type.${k}`)}</p><p className="text-lg font-semibold">{preview.counts[k] ?? 0}</p></div>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><p className="text-xs text-muted">{t("dash.revenue")}</p><p className="font-medium">{formatMoney(preview.revenue)}</p></div>
              <div><p className="text-xs text-muted">{t("dash.expenses")}</p><p className="font-medium">{formatMoney(preview.expenses)}</p></div>
              <div><p className="text-xs text-muted">{t("nav.claims")}</p><p className="font-medium">{formatMoney(preview.claims)}</p></div>
            </div>
            {(preview.missingReceipts > 0 || preview.unapprovedExpenses > 0 || preview.pendingClaims > 0) && (
              <div className="space-y-1 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs">
                {preview.missingReceipts > 0 && <p>{t("acc.warn_missing", { n: preview.missingReceipts })}</p>}
                {preview.unapprovedExpenses > 0 && <p>{t("acc.warn_unapproved", { n: preview.unapprovedExpenses })}</p>}
                {preview.pendingClaims > 0 && <p>{t("acc.warn_claims", { n: preview.pendingClaims })}</p>}
              </div>
            )}
            <p className="text-xs text-muted">{t("acc.zip_structure")}</p>
            <div className="text-xs">
              <p><span className="text-muted">{t("acc.recipients")}:</span> {[...accountants.filter((a) => recipients.has(a.id)).map((a) => a.email), ...emails].join(", ") || "—"}</p>
              <p><span className="text-muted">{t("acc.methods")}:</span> {[...methods].map((m) => t(`acc.method.${m}`)).join(" · ")}</p>
            </div>
            <label className="flex items-start gap-2 rounded-xl border border-border p-3">
              <input type="checkbox" className="mt-0.5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              <span>{t("acc.confirm_text")}</span>
            </label>
            <div className="flex justify-between"><Button variant="outline" onClick={() => setStep(2)}>{t("common.back")}</Button><Button disabled={!confirmed || pending} onClick={send}>{pending ? t("acc.generating") : t("acc.confirm_send")}</Button></div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
