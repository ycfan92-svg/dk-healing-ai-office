"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { ROLES } from "@/lib/permissions";
import { inviteUser, passwordResetLink, resetMfa, setUserActive, updateUser } from "./actions";

export function InviteUser() {
  const { t } = useT();
  const [link, setLink] = useState<{ link: string; emailed: boolean } | null>(null);
  return (
    <>
      <ActionButton size="sm" confirm={{ title: t("users.invite"), description: t("users.invite_desc") }} successMessage={t("users.invited")}
        extra={[
          { name: "full_name", label: t("cust.name"), required: true },
          { name: "email", label: "Email", required: true },
          { name: "role", label: t("users.role"), type: "select", required: true, defaultValue: "employee", options: ROLES.map((r) => ({ value: r, label: t(`role.${r}`) })) },
          { name: "department", label: t("users.department") },
          { name: "is_director", label: t("users.director"), type: "select", defaultValue: "no", options: [{ value: "no", label: t("common.no") }, { value: "yes", label: t("common.yes") }] },
        ]}
        action={async (v) => { const r = await inviteUser(v); if (r.ok && r.data) setLink(r.data); return r; }}>
        {t("users.invite")}
      </ActionButton>
      <LinkDialog title={t("users.invited")} link={link} onClose={() => setLink(null)} />
    </>
  );
}

function LinkDialog({ title, link, onClose }: { title: string; link: { link: string; emailed: boolean } | null; onClose: () => void }) {
  const { t } = useT();
  return (
    <Dialog open={!!link} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} description={link?.emailed ? t("users.link_emailed") : t("users.link_share")}>
        <div className="flex gap-2"><Input readOnly value={link?.link ?? ""} className="font-mono text-xs" /><Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(link!.link); toast.success(t("common.copied")); }}><Copy /></Button></div>
      </DialogContent>
    </Dialog>
  );
}

export function UserRowActions({ u, self }: { u: { id: string; role: string; department: string | null; is_director: boolean; require_mfa: boolean; is_active: boolean }; self: boolean }) {
  const { t } = useT();
  const yn = [{ value: "no", label: t("common.no") }, { value: "yes", label: t("common.yes") }];
  const [link, setLink] = useState<{ link: string; emailed: boolean } | null>(null);
  return (
    <div className="flex justify-end gap-1">
      <ActionButton size="sm" variant="ghost" confirm={{ title: t("users.reset_link"), description: t("users.reset_link_desc") }}
        action={async () => { const r = await passwordResetLink(u.id); if (r.ok && r.data) setLink(r.data); return r; }}>{t("users.reset_link")}</ActionButton>
      <LinkDialog title={t("users.reset_link")} link={link} onClose={() => setLink(null)} />
      <ActionButton size="sm" variant="ghost" confirm={{ title: t("common.edit") }}
        extra={[
          { name: "role", label: t("users.role"), type: "select", required: true, defaultValue: u.role, options: ROLES.map((r) => ({ value: r, label: t(`role.${r}`) })) },
          { name: "department", label: t("users.department"), defaultValue: u.department ?? "" },
          { name: "is_director", label: t("users.director"), type: "select", required: true, defaultValue: u.is_director ? "yes" : "no", options: yn },
          { name: "require_mfa", label: t("users.require_mfa"), type: "select", required: true, defaultValue: u.require_mfa ? "yes" : "no", options: yn },
        ]}
        action={(v) => updateUser(u.id, v)}>{t("common.edit")}</ActionButton>
      <ActionButton size="sm" variant="ghost" confirm={{ title: t("users.reset_mfa"), description: t("users.reset_mfa_desc") }} action={() => resetMfa(u.id)}>{t("users.reset_mfa")}</ActionButton>
      {!self && <ActionButton size="sm" variant="ghost" confirm={{ title: u.is_active ? t("bank.deactivate") : t("bank.activate"), description: u.is_active ? t("users.deactivate_desc") : undefined }} action={() => setUserActive(u.id, !u.is_active)}>{u.is_active ? t("bank.deactivate") : t("bank.activate")}</ActionButton>}
    </div>
  );
}
