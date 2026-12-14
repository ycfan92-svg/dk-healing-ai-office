"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { formatDateTime } from "@/lib/utils";
import { createAccountantRequest, updateSubmissionStatus } from "../../actions";
import { newSecureLink, regeneratePackage, revokeSecureLink } from "../../send-actions";

export function SubmissionActions({ id, status, canUpdate, canManage, canRequest }: { id: string; status: string; canUpdate: boolean; canManage: boolean; canRequest: boolean }) {
  const { t } = useT();
  const live = !["draft", "cancelled"].includes(status);
  return (
    <>
      {canUpdate && live && status === "sent" && <ActionButton size="sm" variant="outline" action={() => updateSubmissionStatus(id, "acknowledged")}>{t("acc.acknowledge")}</ActionButton>}
      {canUpdate && live && ["sent", "acknowledged"].includes(status) && <ActionButton size="sm" variant="outline" action={() => updateSubmissionStatus(id, "in_progress")}>{t("status.in_progress")}</ActionButton>}
      {canUpdate && live && status !== "completed" && <ActionButton size="sm" variant="outline" confirm={{ title: t("acc.mark_completed") }} action={() => updateSubmissionStatus(id, "completed")}>{t("acc.mark_completed")}</ActionButton>}
      {canRequest && live && (
        <ActionButton size="sm" variant="ghost" note={{ label: t("common.description"), required: true }}
          extra={[{ name: "type", label: t("acc.request_type"), type: "select", required: true, defaultValue: "missing_document", options: ["missing_document", "clarification", "correction"].map((v) => ({ value: v, label: t(`acc.req.${v}`) })) }]}
          action={(v) => createAccountantRequest({ entityType: "general", submissionId: id, requestType: v.type as "clarification", message: v.note })}>
          {t("acc.new_request")}
        </ActionButton>
      )}
      {canManage && live && (
        <ActionButton size="sm" variant="ghost" confirm={{ title: t("acc.regenerate"), description: t("acc.regenerate_desc") }} action={() => regeneratePackage(id)}>
          {t("acc.regenerate")}
        </ActionButton>
      )}
    </>
  );
}

type Link = { id: string; expires_at: string; download_count: number; max_downloads: number; revoked_at: string | null; created_at: string };

export function SecureLinks({ id, links }: { id: string; links: Link[] }) {
  const { t } = useT();
  const [fresh, setFresh] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader title={t("acc.method.secure_link")} />
      <CardBody className="space-y-3 text-sm">
        {fresh && (
          <div className="space-y-1">
            <p className="text-xs text-muted">{t("acc.link_once")}</p>
            <div className="flex gap-2"><Input readOnly value={fresh} className="font-mono text-xs" /><Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(fresh); toast.success(t("common.copied")); }}><Copy /></Button></div>
          </div>
        )}
        {links.map((l) => {
          const expired = new Date(l.expires_at) < new Date();
          return (
            <div key={l.id} className="flex items-center justify-between gap-2 text-xs">
              <span>{formatDateTime(l.created_at)} · {l.download_count}/{l.max_downloads} · {l.revoked_at ? t("acc.revoked") : expired ? t("acc.expired") : `${t("acc.expires")} ${formatDateTime(l.expires_at)}`}</span>
              {!l.revoked_at && !expired && <ActionButton size="sm" variant="ghost" confirm={{ title: t("acc.revoke") }} action={() => revokeSecureLink(l.id, id)}>{t("acc.revoke")}</ActionButton>}
            </div>
          );
        })}
        <ActionButton size="sm" variant="outline" extra={[{ name: "hours", label: t("acc.valid_hours"), type: "number", required: true, defaultValue: "72" }]}
          action={async (v) => { const r = await newSecureLink(id, Number(v.hours)); if (r.ok && r.data) setFresh(r.data.link); return r; }}>
          {t("acc.new_link")}
        </ActionButton>
      </CardBody>
    </Card>
  );
}
