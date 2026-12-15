"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FlaskConical, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/action-button";
import { lbl, PRIORITY, tx, type Loc } from "@/lib/hq/labels";
import { runAutomation, setAutomationStatus } from "../actions";

export function RunButtons({ loc, code, enabled }: { loc: Loc; code: string; enabled: boolean }) {
  const T = tx(loc);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ message: string; details?: { title: string; objective: string | null; priority: string }[]; dry: boolean } | null>(null);
  const go = (dry: boolean) => start(async () => {
    const r = await runAutomation(code, dry);
    if (!r.ok) { toast.error(r.error); router.refresh(); return; }
    setResult({ message: r.data!.message, details: r.data!.details, dry });
    toast.success(r.data!.message);
    router.refresh();
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={pending} onClick={() => go(true)}><FlaskConical />{T("测试运行（不写入）", "Dry run (no changes)")}</Button>
        {enabled && <Button size="sm" disabled={pending} onClick={() => go(false)}><Play />{T("立即执行", "Run now")}</Button>}
      </div>
      {result && (
        <div className="rounded-lg bg-surface-2/60 p-3 text-sm">
          <p className="font-medium">{result.message}</p>
          {result.dry && (result.details ?? []).length > 0 && (
            <ul className="mt-2 space-y-2">
              {result.details!.map((d, i) => <li key={i}><b>{d.title}</b> <span className="text-xs text-muted">({lbl(loc, PRIORITY, d.priority)})</span><p className="whitespace-pre-line text-xs text-muted">{d.objective}</p></li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function ToggleAutomation({ loc, id, status, canEnable }: { loc: Loc; id: string; status: string; canEnable: boolean }) {
  const T = tx(loc);
  if (status === "enabled") return <ActionButton size="sm" variant="outline" confirm={{ title: T("暂停这个自动化？", "Pause this automation?") }} action={() => setAutomationStatus(id, "paused")}>{T("暂停", "Pause")}</ActionButton>;
  if (!canEnable) return null;
  return <ActionButton size="sm" variant="gold" action={() => setAutomationStatus(id, "enabled")}>{status === "paused" ? T("恢复", "Resume") : T("启用", "Enable")}</ActionButton>;
}
