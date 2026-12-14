"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { markNotificationsRead } from "@/app/actions/preferences";

export function MarkAllRead() {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => { await markNotificationsRead(); router.refresh(); })}>{t("notif.mark_all")}</Button>;
}
