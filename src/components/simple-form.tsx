"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export type FormField = { name: string; label: string; type?: "text" | "number" | "date" | "email" | "select" | "textarea"; required?: boolean; options?: { value: string; label: string }[]; hint?: string; wide?: boolean; disabled?: boolean };

/** Inline form bound to a server action; shows the server's validation error on failure. */
export function SimpleForm({ fields, initial, action, submitLabel, readOnly }: {
  fields: FormField[]; initial: Record<string, string>; action: (v: Record<string, string>) => Promise<ActionResult<unknown>>; submitLabel?: string; readOnly?: boolean;
}) {
  const { t } = useT();
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await action(v);
        if (!r.ok) return void toast.error(r.error);
        toast.success(t("common.saved"));
        router.refresh();
      });
    }}>
      {fields.map((f) => (
        <Field key={f.name} label={f.label} required={f.required} hint={f.hint} className={cn(f.wide && "sm:col-span-2")}>
          {f.type === "select" ? (
            <Select value={v[f.name] ?? ""} onChange={set(f.name)} required={f.required} disabled={readOnly || f.disabled}>
              {!f.required && <option value="">—</option>}
              {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          ) : f.type === "textarea" ? (
            <Textarea value={v[f.name] ?? ""} onChange={set(f.name)} required={f.required} disabled={readOnly || f.disabled} />
          ) : (
            <Input type={f.type ?? "text"} step={f.type === "number" ? "any" : undefined} value={v[f.name] ?? ""} onChange={set(f.name)} required={f.required} disabled={readOnly || f.disabled} />
          )}
        </Field>
      ))}
      {!readOnly && <div className="sm:col-span-2"><Button type="submit" disabled={pending}>{pending ? t("common.loading") : submitLabel ?? t("common.save")}</Button></div>}
    </form>
  );
}
