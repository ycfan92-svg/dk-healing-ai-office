"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { setClaimExpenses, updateClaimDetails } from "../actions";

export function ClaimItemsEditor({ claimId, current, eligible }: { claimId: string; current: { id: string; label: string }[]; eligible: { id: string; label: string }[] }) {
  const { t } = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(new Set(current.map((c) => c.id)));
  const [pending, start] = useTransition();
  const all = [...current, ...eligible.filter((e) => !current.some((c) => c.id === e.id))];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{t("common.edit")}</Button>
      <DialogContent title={t("clm.select_expenses")}>
        <ul className="max-h-80 space-y-1 overflow-y-auto">
          {all.map((e) => (
            <li key={e.id}><label className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
              <input type="checkbox" className="accent-[var(--gold)]" checked={sel.has(e.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })} />{e.label}
            </label></li>
          ))}
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
          <Button disabled={pending} onClick={() => start(async () => {
            const res = await setClaimExpenses(claimId, [...sel]);
            if (!res.ok) { toast.error(res.error); return; }
            setOpen(false); router.refresh();
          })}>{t("common.save")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ClaimDetailsEditor({ claimId, initial }: { claimId: string; initial: { remarks: string; bank_name: string; bank_account_name: string; bank_account_number: string } }) {
  const { t } = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{t("common.edit")}</Button>
      <DialogContent title={t("clm.bank")}>
        <div className="space-y-3">
          <Field label="Bank"><Input value={v.bank_name} onChange={(e) => setV({ ...v, bank_name: e.target.value })} /></Field>
          <Field label="Account name"><Input value={v.bank_account_name} onChange={(e) => setV({ ...v, bank_account_name: e.target.value })} /></Field>
          <Field label="Account number"><Input value={v.bank_account_number} onChange={(e) => setV({ ...v, bank_account_number: e.target.value })} /></Field>
          <Field label={t("common.remarks")}><Textarea value={v.remarks} onChange={(e) => setV({ ...v, remarks: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
            <Button disabled={pending} onClick={() => start(async () => {
              const res = await updateClaimDetails(claimId, v);
              if (!res.ok) { toast.error(res.error); return; }
              setOpen(false); router.refresh();
            })}>{t("common.save")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
