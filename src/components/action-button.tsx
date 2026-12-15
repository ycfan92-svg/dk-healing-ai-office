"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action";
import { useT } from "@/lib/i18n/client";

type Extra = { name: string; label: string; type?: "text" | "date" | "number" | "select" | "textarea" | "time"; required?: boolean; options?: { value: string; label: string }[]; defaultValue?: string; hint?: string };

/**
 * Button that runs a server action, optionally after a confirmation dialog that
 * collects a note/reason and extra fields. Shows the real server error on failure.
 */
export function ActionButton({
  action, children, confirm, note, extra = [], successMessage, redirectTo, ...props
}: Omit<ButtonProps, "onClick"> & {
  action: (values: Record<string, string>) => Promise<ActionResult<unknown>>;
  confirm?: { title: string; description?: string };
  note?: { label: string; required?: boolean };
  extra?: Extra[];
  successMessage?: string;
  redirectTo?: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(extra.map((e) => [e.name, e.defaultValue ?? ""])));

  function exec() {
    start(async () => {
      const res = await action(values);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(successMessage ?? t("common.saved"));
      setOpen(false);
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    });
  }

  const needsDialog = !!confirm || !!note || extra.length > 0;
  return (
    <>
      <Button {...props} disabled={pending || props.disabled} onClick={() => (needsDialog ? setOpen(true) : exec())}>{children}</Button>
      {needsDialog && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent title={confirm?.title ?? String(children)} description={confirm?.description}>
            <form onSubmit={(e) => { e.preventDefault(); exec(); }} className="space-y-3">
              {extra.map((x) => (
                <Field key={x.name} label={x.label} required={x.required} hint={x.hint}>
                  {x.type === "textarea" ? (
                    <Textarea required={x.required} value={values[x.name]} onChange={(e) => setValues((v) => ({ ...v, [x.name]: e.target.value }))} />
                  ) : x.type === "select" ? (
                    <select className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm" value={values[x.name]} required={x.required}
                      onChange={(e) => setValues((v) => ({ ...v, [x.name]: e.target.value }))}>
                      <option value="">—</option>
                      {x.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : (
                    <Input type={x.type ?? "text"} step={x.type === "number" ? "0.01" : undefined} required={x.required} value={values[x.name]}
                      onChange={(e) => setValues((v) => ({ ...v, [x.name]: e.target.value }))} />
                  )}
                </Field>
              ))}
              {note && (
                <Field label={note.label} required={note.required}>
                  <Textarea value={values.note ?? ""} required={note.required} onChange={(e) => setValues((v) => ({ ...v, note: e.target.value }))} />
                </Field>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
                <Button type="submit" variant={props.variant === "danger" ? "danger" : "default"} disabled={pending}>{pending ? t("common.loading") : t("common.confirm")}</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
