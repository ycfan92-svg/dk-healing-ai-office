"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Search, X } from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

export type FilterDef = { name: string; label: string; options: { value: string; label: string }[] };

export function FilterBar({ filters = [], dates = true, search = true }: { filters?: FilterDef[]; dates?: boolean; search?: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const qParam = params.get("q") ?? "";
  const [q, setQ] = useState(qParam);
  const [prevQ, setPrevQ] = useState(qParam);
  if (prevQ !== qParam) { setPrevQ(qParam); setQ(qParam); } // keep the box in sync when the URL changes

  function update(key: string, value: string) {
    const sp = new URLSearchParams(params.toString());
    if (value) sp.set(key, value); else sp.delete(key);
    sp.delete("page");
    router.push(`${pathname}?${sp.toString()}`);
  }
  const active = Array.from(params.keys()).some((k) => k !== "page");

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {search && (
        <form onSubmit={(e) => { e.preventDefault(); update("q", q.trim()); }} className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("common.search")} className="pl-9" />
        </form>
      )}
      {filters.map((f) => (
        <Select key={f.name} value={params.get(f.name) ?? ""} onChange={(e) => update(f.name, e.target.value)} className="w-auto min-w-36" aria-label={f.label}>
          <option value="">{f.label}: {t("common.all")}</option>
          {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      ))}
      {dates && (
        <div className="flex items-center gap-1.5">
          <Input type="date" value={params.get("from") ?? ""} onChange={(e) => update("from", e.target.value)} className="w-38" aria-label={t("common.from")} />
          <span className="text-muted">–</span>
          <Input type="date" value={params.get("to") ?? ""} onChange={(e) => update("to", e.target.value)} className="w-38" aria-label={t("common.to")} />
        </div>
      )}
      {active && <Button variant="ghost" size="sm" onClick={() => router.push(pathname)}><X />{t("common.reset")}</Button>}
    </div>
  );
}

export function Pagination({ page, total, pageSize }: { page: number; total: number; pageSize: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { t } = useT();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return <p className="mt-3 text-xs text-muted">{total} records</p>;
  const go = (p: number) => { const sp = new URLSearchParams(params.toString()); sp.set("page", String(p)); router.push(`${pathname}?${sp}`); };
  return (
    <div className="mt-3 flex items-center justify-between text-xs text-muted">
      <span>{total} records · {t("common.page")} {page}/{pages}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => go(page - 1)}>{t("common.previous")}</Button>
        <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => go(page + 1)}>{t("common.next")}</Button>
      </div>
    </div>
  );
}

/** Link to the Excel export endpoint carrying the current filters. */
export function ExportButton({ report, label }: { report: string; label: string }) {
  const params = useSearchParams();
  const sp = new URLSearchParams(params.toString());
  sp.delete("page");
  return (
    <Button asChild variant="outline" size="sm">
      <a href={`/api/exports/${report}?${sp.toString()}`}>{label}</a>
    </Button>
  );
}
