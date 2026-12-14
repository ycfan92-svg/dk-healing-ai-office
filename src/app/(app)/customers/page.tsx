import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { can } from "@/lib/permissions";
import { pageRange, PAGE_SIZE } from "@/lib/data";
import { formatDate, pgSearch } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { FilterBar, Pagination } from "@/components/filter-bar";
import { CustomerForm } from "./customer-actions";

export const metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireCapability("customers.view");
  const { t } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const { from, to, page } = pageRange(Number(sp.page));
  let q = supabase.from("customers").select("id, ref_no, full_name, company_name, email, phone, country, membership_status, is_active, created_at", { count: "exact" });
  if (sp.q) { const x = pgSearch(sp.q); q = q.or(`full_name.ilike.%${x}%,company_name.ilike.%${x}%,email.ilike.%${x}%,phone.ilike.%${x}%,ref_no.ilike.%${x}%`); }
  if (sp.active !== "all") q = q.eq("is_active", sp.active !== "no");
  const { data: rows, count } = await q.order("created_at", { ascending: false }).range(from, to);
  return (
    <div>
      <PageHeader title={t("cust.title")} description={t("cust.subtitle")} actions={can(s.role, "customers.manage") && <CustomerForm label={t("cust.new")} />} />
      <FilterBar dates={false} filters={[{ name: "active", label: t("common.status"), options: [{ value: "all", label: t("common.all") }, { value: "no", label: t("cust.inactive") }] }]} />
      <Card>
        <Table>
          <thead><tr><Th>{t("common.reference")}</Th><Th>{t("cust.name")}</Th><Th className="hidden md:table-cell">Email</Th><Th className="hidden md:table-cell">{t("cust.phone")}</Th><Th className="hidden lg:table-cell">{t("cust.membership")}</Th><Th className="hidden lg:table-cell">{t("common.created_at")}</Th></tr></thead>
          <tbody>
            {(rows ?? []).length === 0 && <EmptyRow colSpan={6}>{t("common.no_records")}</EmptyRow>}
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="hover:bg-surface-2/50">
                <Td><Link href={`/customers/${r.id}`} className="whitespace-nowrap font-mono text-xs font-medium hover:text-gold">{r.ref_no}</Link></Td>
                <Td>{r.full_name}{r.company_name && <span className="block text-xs text-muted">{r.company_name}</span>}{!r.is_active && <Badge className="ml-1">{t("cust.inactive")}</Badge>}</Td>
                <Td className="hidden md:table-cell">{r.email}</Td>
                <Td className="hidden md:table-cell">{r.phone}</Td>
                <Td className="hidden lg:table-cell">{r.membership_status ?? "—"}</Td>
                <Td className="hidden text-muted lg:table-cell">{formatDate(r.created_at)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} />
    </div>
  );
}
