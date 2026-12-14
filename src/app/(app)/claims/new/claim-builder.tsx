"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n/client";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { createClaim } from "../actions";

type Exp = { id: string; ref_no: string | null; transaction_date: string | null; vendor_name: string | null; category_name: string | null; description: string | null; currency: string | null; original_amount: number; amount_myr: number; receipt_missing: boolean | null; status: string | null };

export function ClaimBuilder({ expenses, claimant, people }: {
  expenses: Exp[];
  claimant: { id: string; full_name: string; department: string | null; bank_name: string | null; bank_account_name: string | null; bank_account_number: string | null; is_director: boolean };
  people: { id: string; name: string }[];
}) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set(expenses.map((e) => e.id)));
  const [bank, setBank] = useState({ bank_name: claimant.bank_name ?? "", bank_account_name: claimant.bank_account_name ?? claimant.full_name, bank_account_number: claimant.bank_account_number ?? "" });
  const [remarks, setRemarks] = useState("");
  const total = useMemo(() => expenses.filter((e) => selected.has(e.id)).reduce((a, e) => a + e.amount_myr, 0), [selected, expenses]);
  const missing = expenses.filter((e) => selected.has(e.id) && e.receipt_missing).length;

  function toggle(id: string) {
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function save(submit: boolean) {
    start(async () => {
      const res = await createClaim({ claimant_id: claimant.id, expense_ids: [...selected], remarks, ...bank, submit });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(t("common.saved"));
      router.push(`/claims/${res.data!.id}`);
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title={t("clm.select_expenses")} description={`${claimant.full_name}${claimant.department ? " · " + claimant.department : ""}`}
          action={people.length > 0 ? (
            <Select value={claimant.id} onChange={(e) => router.push(`/claims/new?claimant=${e.target.value}`)} className="w-48">
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          ) : undefined} />
        <CardBody className="p-0">
          {expenses.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-muted">{t("clm.no_eligible")}<div className="mt-3"><Button asChild size="sm" variant="outline"><Link href="/expenses/new">{t("exp.add")}</Link></Button></div></div>
          ) : (
            <ul className="divide-y divide-border">
              {expenses.map((e) => (
                <li key={e.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-5 py-3 hover:bg-surface-2/50">
                    <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} className="size-4 accent-[var(--gold)]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm"><span className="font-mono text-xs text-muted">{e.ref_no}</span> · {e.vendor_name}</p>
                      <p className="truncate text-xs text-muted">{formatDate(e.transaction_date)} · {e.category_name} {e.description ? `· ${e.description}` : ""}</p>
                    </div>
                    {e.receipt_missing && <Badge tone="warning">{t("exp.missing_receipt")}</Badge>}
                    <div className="text-right text-sm tabular">
                      <p className="font-medium">{formatMoney(e.amount_myr)}</p>
                      {e.currency !== "MYR" && <p className="text-xs text-muted">{formatMoney(e.original_amount, e.currency!)}</p>}
                    </div>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      <div className="space-y-4">
        <Card>
          <CardHeader title={t("clm.total")} />
          <CardBody className="space-y-3">
            <p className="text-2xl font-semibold tabular">{formatMoney(total)}</p>
            <p className="text-xs text-muted">{selected.size} item(s){missing ? ` · ${missing} ${t("exp.missing_receipt").toLowerCase()}` : ""}</p>
            {claimant.is_director && <p className="rounded-lg bg-gold-soft px-3 py-2 text-xs">{t("clm.type.director_advance")} — {t("clm.advance_note")}</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("clm.bank")} />
          <CardBody className="space-y-3">
            <Field label="Bank"><Input value={bank.bank_name} onChange={(e) => setBank({ ...bank, bank_name: e.target.value })} placeholder="Maybank / CIMB / Public Bank…" /></Field>
            <Field label="Account name"><Input value={bank.bank_account_name} onChange={(e) => setBank({ ...bank, bank_account_name: e.target.value })} /></Field>
            <Field label="Account number"><Input value={bank.bank_account_number} onChange={(e) => setBank({ ...bank, bank_account_number: e.target.value })} inputMode="numeric" /></Field>
            <Field label={t("common.remarks")}><Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} /></Field>
          </CardBody>
        </Card>
        <div className="flex gap-2">
          <Button className="flex-1" disabled={pending || selected.size === 0} onClick={() => save(true)}>{t("clm.action.submit")}</Button>
          <Button variant="outline" disabled={pending || selected.size === 0} onClick={() => save(false)}>{t("common.save_draft")}</Button>
        </div>
      </div>
    </div>
  );
}
