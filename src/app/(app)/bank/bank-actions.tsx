"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { addTransaction, createAccount, createTransfer, importTransactions, setAccountActive, voidTransaction } from "./actions";

type Opt = { value: string; label: string };
const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

export function AddAccount({ currencies }: { currencies: Opt[] }) {
  const { t } = useT();
  return (
    <ActionButton size="sm" confirm={{ title: t("bank.add_account") }}
      extra={[
        { name: "name", label: t("common.name"), required: true },
        { name: "account_type", label: t("bank.account_type"), type: "select", required: true, defaultValue: "bank", options: ["bank", "cash", "stripe", "ewallet", "founder_advance", "other"].map((v) => ({ value: v, label: t(`bank.type.${v}`) })) },
        { name: "currency", label: t("common.currency"), type: "select", required: true, defaultValue: "MYR", options: currencies },
        { name: "bank_name", label: t("bank.bank_name") },
        { name: "account_number_last4", label: t("bank.last4") },
        { name: "opening_balance", label: t("bank.opening_balance"), type: "number", defaultValue: "0" },
        { name: "opening_date", label: t("bank.opening_date"), type: "date", required: true, defaultValue: today() },
      ]}
      action={(v) => createAccount(v)}>{t("bank.add_account")}</ActionButton>
  );
}

export function AddTransaction({ accounts }: { accounts: Opt[] }) {
  const { t } = useT();
  return (
    <ActionButton size="sm" variant="outline" confirm={{ title: t("bank.add_tx"), description: t("bank.add_tx_desc") }}
      extra={[
        { name: "account_id", label: t("bank.account"), type: "select", required: true, options: accounts },
        { name: "transaction_date", label: t("common.date"), type: "date", required: true, defaultValue: today() },
        { name: "direction", label: t("bank.direction"), type: "select", required: true, defaultValue: "out", options: [{ value: "in", label: t("bank.money_in") }, { value: "out", label: t("bank.money_out") }] },
        { name: "amount", label: t("common.amount"), type: "number", required: true },
        { name: "description", label: t("common.description"), required: true },
        { name: "reference", label: t("common.reference") },
      ]}
      action={(v) => addTransaction(v)}>{t("bank.add_tx")}</ActionButton>
  );
}

export function Transfer({ accounts }: { accounts: Opt[] }) {
  const { t } = useT();
  return (
    <ActionButton size="sm" variant="outline" confirm={{ title: t("bank.transfer"), description: t("bank.transfer_desc") }}
      extra={[
        { name: "from", label: t("bank.from_account"), type: "select", required: true, options: accounts },
        { name: "to", label: t("bank.to_account"), type: "select", required: true, options: accounts },
        { name: "date", label: t("common.date"), type: "date", required: true, defaultValue: today() },
        { name: "amount", label: t("common.amount"), type: "number", required: true },
        { name: "to_amount", label: t("bank.to_amount"), type: "number" },
        { name: "reference", label: t("common.reference") },
      ]}
      action={(v) => createTransfer(v)}>{t("bank.transfer")}</ActionButton>
  );
}

export function VoidTx({ id }: { id: string }) {
  const { t } = useT();
  return <ActionButton size="sm" variant="ghost" confirm={{ title: t("common.void") }} note={{ label: t("common.reason"), required: true }} action={(v) => voidTransaction(id, v.note)}>{t("common.void")}</ActionButton>;
}

export function AccountToggle({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  return <ActionButton size="sm" variant="ghost" className="h-6 px-2 text-xs" action={() => setAccountActive(id, !active)}>{active ? t("bank.deactivate") : t("bank.activate")}</ActionButton>;
}

/** Parses a CSV bank statement in the browser (Date, Description, Amount or Debit/Credit, Reference). */
function parseCsv(text: string) {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  const split = (l: string) => {
    const out: string[] = []; let cur = ""; let q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) { out.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  const head = split(lines[0] ?? "").map((h) => h.toLowerCase());
  const idx = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)));
  const di = idx("date"), de = idx("description", "particular", "details", "narrative"), am = idx("amount"), dr = idx("debit", "withdrawal"), cr = idx("credit", "deposit"), rf = idx("reference", "ref");
  if (di < 0 || de < 0 || (am < 0 && dr < 0 && cr < 0)) throw new Error("CSV needs Date, Description and Amount (or Debit/Credit) columns");
  const num = (s: string | undefined) => { const n = Number((s ?? "").replace(/[^0-9.\-]/g, "")); return Number.isFinite(n) ? n : 0; };
  const toIso = (s: string) => {
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); // Malaysian banks use DD/MM/YYYY
    if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return "";
  };
  const rows = [];
  for (const l of lines.slice(1)) {
    const c = split(l);
    const date = toIso(c[di] ?? "");
    const amount = am >= 0 ? num(c[am]) : num(c[cr]) - num(c[dr]);
    if (!date || !amount) continue;
    rows.push({ date, description: (c[de] || "Bank line").slice(0, 300), amount, reference: rf >= 0 ? c[rf] : undefined });
  }
  return rows;
}

export function ImportCsv({ accounts }: { accounts: Opt[] }) {
  const { t } = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState("");
  const [rows, setRows] = useState<ReturnType<typeof parseCsv>>([]);
  const [pending, start] = useTransition();
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{t("bank.import")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={t("bank.import")} description={t("bank.import_desc")}>
          <div className="space-y-3">
            <Field label={t("bank.account")} required>
              <Select value={account} onChange={(e) => setAccount(e.target.value)}><option value="">—</option>{accounts.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</Select>
            </Field>
            <Field label="CSV">
              <input type="file" accept=".csv,text/csv" className="text-sm" onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try { setRows(parseCsv(await f.text())); } catch (err) { toast.error((err as Error).message); setRows([]); }
              }} />
            </Field>
            {rows.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-border text-xs">
                {rows.slice(0, 50).map((r, i) => <div key={i} className="flex justify-between gap-2 border-b border-border/60 px-2 py-1"><span>{r.date}</span><span className="flex-1 truncate">{r.description}</span><span className={r.amount > 0 ? "text-success" : ""}>{r.amount.toFixed(2)}</span></div>)}
                {rows.length > 50 && <p className="px-2 py-1 text-muted">+{rows.length - 50}</p>}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
              <Button disabled={!account || !rows.length || pending} onClick={() => start(async () => {
                const res = await importTransactions(account, rows);
                if (!res.ok) return void toast.error(res.error);
                toast.success(t("bank.imported", { n: res.data?.inserted ?? 0, s: res.data?.skipped ?? 0 }));
                setOpen(false); setRows([]); router.refresh();
              })}>{t("bank.import_n", { n: rows.length })}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
