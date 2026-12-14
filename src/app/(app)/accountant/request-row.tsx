"use client";
import Link from "next/link";
import { Card, CardBody } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { ActionButton } from "@/components/action-button";
import { useT } from "@/lib/i18n/client";
import { formatDateTime } from "@/lib/utils";
import { respondRequest } from "./actions";

const HREF: Record<string, string> = { expense: "/expenses", claim: "/claims", sales_invoice: "/sales-invoices", supplier_invoice: "/supplier-invoices" };

export function RequestRow({ r, canRespond, canResolve }: {
  r: { id: string; entity_type: string; entity_id: string | null; entity_ref: string | null; request_type: string; message: string; status: string; response: string | null; created_at: string; by: string };
  canRespond: boolean; canResolve: boolean;
}) {
  const { t } = useT();
  const href = r.entity_id && HREF[r.entity_type] ? `${HREF[r.entity_type]}/${r.entity_id}` : null;
  return (
    <Card>
      <CardBody className="space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone(r.status)}>{t(`status.${r.status}`)}</Badge>
          <span className="font-medium">{t(`acc.req.${r.request_type}`)}</span>
          {href ? <Link href={href} className="font-mono text-xs hover:text-gold">{r.entity_ref ?? t(`acc.type.${r.entity_type}`)}</Link> : <span className="text-xs text-muted">{r.entity_ref ?? t(`acc.type.${r.entity_type}`)}</span>}
          <span className="ml-auto text-xs text-muted">{r.by} · {formatDateTime(r.created_at)}</span>
        </div>
        <p className="whitespace-pre-wrap">{r.message}</p>
        {r.response && <p className="rounded-lg bg-surface-2 p-2 text-muted"><span className="font-medium text-foreground">{t("acc.response")}:</span> {r.response}</p>}
        {r.status !== "resolved" && (
          <div className="flex gap-2">
            {canRespond && (
              <ActionButton size="sm" variant="outline" note={{ label: t("acc.response"), required: true }} action={(v) => respondRequest(r.id, v.note, false)}>
                {t("acc.respond")}
              </ActionButton>
            )}
            {canResolve && (
              <ActionButton size="sm" variant="ghost" confirm={{ title: t("acc.resolve") }} action={() => respondRequest(r.id, "", true)}>
                {t("acc.resolve")}
              </ActionButton>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
