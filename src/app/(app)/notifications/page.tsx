import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { cn, formatDateTime } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { MarkAllRead } from "./mark-read";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const s = await requireSession();
  const { t } = await getT();
  const supabase = await createClient();
  const { data: rows } = await supabase.from("notifications").select("*").eq("user_id", s.userId).order("created_at", { ascending: false }).limit(200);
  const unread = (rows ?? []).filter((r) => !r.read_at).length;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("nav.notifications")} description={t("notif.unread", { n: unread })} actions={unread > 0 && <MarkAllRead />} />
      <Card>
        <CardBody className="divide-y divide-border p-0">
          {(rows ?? []).length === 0 && <p className="p-6 text-center text-sm text-muted">{t("notif.empty")}</p>}
          {(rows ?? []).map((n) => {
            const body = (
              <div className={cn("flex gap-3 px-4 py-3", !n.read_at && "bg-gold/5")}>
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-gold")} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{n.title}</p>
                  {n.body && <p className="text-sm text-muted">{n.body}</p>}
                  <p className="mt-0.5 text-xs text-muted">{formatDateTime(n.created_at)}</p>
                </div>
              </div>
            );
            return n.link ? <Link key={n.id} href={n.link} className="block hover:bg-surface-2/60">{body}</Link> : <div key={n.id}>{body}</div>;
          })}
        </CardBody>
      </Card>
    </div>
  );
}
