import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { InviteUser, UserRowActions } from "./user-actions";

export const metadata = { title: "User Management" };

export default async function UsersPage() {
  const s = await requireCapability("users.manage");
  const { t } = await getT();
  const supabase = await createClient();
  const { data: users } = await supabase.from("profiles").select("*").order("is_active", { ascending: false }).order("full_name");
  return (
    <div>
      <PageHeader title={t("users.title")} description={t("users.subtitle")} actions={<InviteUser />} />
      <Card>
        <Table>
          <thead><tr><Th>{t("cust.name")}</Th><Th>{t("users.role")}</Th><Th className="hidden md:table-cell">{t("users.department")}</Th><Th className="hidden lg:table-cell">2FA</Th><Th className="hidden lg:table-cell">{t("common.created_at")}</Th><Th /></tr></thead>
          <tbody>
            {(users ?? []).length === 0 && <EmptyRow colSpan={6}>{t("common.no_records")}</EmptyRow>}
            {(users ?? []).map((u) => (
              <tr key={u.id} className={u.is_active ? "hover:bg-surface-2/50" : "opacity-50"}>
                <Td>{u.full_name}<span className="block text-xs text-muted">{u.email}</span></Td>
                <Td><Badge tone={u.role === "owner" ? "gold" : "neutral"}>{t(`role.${u.role}`)}</Badge>{u.is_director && <Badge tone="gold" className="ml-1">{t("users.director")}</Badge>}{!u.is_active && <Badge tone="danger" className="ml-1">{t("users.inactive")}</Badge>}</Td>
                <Td className="hidden md:table-cell">{u.department ?? "—"}</Td>
                <Td className="hidden lg:table-cell">{u.require_mfa ? t("users.required") : t("common.optional")}</Td>
                <Td className="hidden text-muted lg:table-cell">{formatDate(u.created_at)}</Td>
                <Td align="right"><UserRowActions u={{ id: u.id, role: u.role, department: u.department, is_director: u.is_director, require_mfa: u.require_mfa, is_active: u.is_active }} self={u.id === s.userId} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
