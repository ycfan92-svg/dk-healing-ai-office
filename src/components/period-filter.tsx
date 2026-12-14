"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function PeriodFilter({ value, from, to }: { value: string; from: string; to: string }) {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [period, setPeriod] = useState(value);
  const [f, setF] = useState(from);
  const [tt, setT] = useState(to);

  function apply(p: string, ff?: string, tto?: string) {
    const sp = new URLSearchParams(params.toString());
    sp.set("period", p);
    if (p === "custom") { sp.set("from", ff ?? f); sp.set("to", tto ?? tt); } else { sp.delete("from"); sp.delete("to"); }
    router.push(`${pathname}?${sp.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={period} onChange={(e) => { setPeriod(e.target.value); if (e.target.value !== "custom") apply(e.target.value); }} className="w-40">
        {["this_month", "last_month", "this_quarter", "this_year", "custom"].map((k) => <option key={k} value={k}>{t(`period.${k}`)}</option>)}
      </Select>
      {period === "custom" && (
        <>
          <Input type="date" value={f} onChange={(e) => setF(e.target.value)} className="w-38" />
          <span className="text-muted">–</span>
          <Input type="date" value={tt} onChange={(e) => setT(e.target.value)} className="w-38" />
          <Button size="sm" variant="outline" onClick={() => apply("custom")}>{t("common.apply")}</Button>
        </>
      )}
    </div>
  );
}
