"use client";
import { RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/action-button";
import { useT } from "@/lib/i18n/client";
import { discardScan } from "../actions";

export function ScanActions({ id, status }: { id: string; status: string }) {
  const { t } = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (status === "confirmed" || status === "discarded") return null;
  return (
    <>
      <Button variant="outline" size="sm" disabled={busy} onClick={async () => {
        setBusy(true);
        const res = await fetch("/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scanIds: [id] }) });
        setBusy(false);
        if (!res.ok) toast.error((await res.json()).error);
        router.refresh();
      }}><RefreshCw className={busy ? "animate-spin" : ""} />{t("scan.read")}</Button>
      <ActionButton variant="ghost" size="sm" className="text-danger" confirm={{ title: t("scan.discard") }} action={() => discardScan(id)} redirectTo="/scanner"><Trash2 />{t("scan.discard")}</ActionButton>
    </>
  );
}
