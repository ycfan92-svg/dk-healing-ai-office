import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { pageRange, PAGE_SIZE } from "@/lib/data";
import { formatDateTime, pgSearch, titleCase } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { FilterBar, Pagination } from "@/components/filter-bar";

export const metadata = { title: "Audit Logs" };
const ENTITIES = ["expenses", "claims", "sales_invoices", "supplier_invoices", "income_records", "invoice_payments", "bank_transactions", "financial_accounts", "profiles", "company_settings", "attachments", "accountant_submission", "report", "user", "income"];

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireCapability("audit.view");
  const { t } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const { from, to, page } = pageRange(Number(sp.page));
  let q = supabase.from("audit_logs").select("*", { count: "exact" });
  if (sp.entity) q = q.eq("entity_type", sp.entity);
  if (sp.from) q = q.gte("occurred_at", `${sp.from}T00:00:00+08:00`);
  if (sp.to) q = q.lte("occurred_at", `${sp.to}T23:59:59+08:00`);
  if (sp.q) { const x = pgSearch(sp.q); q = q.or(`actor_email.ilike.%${x}%,action.ilike.%${x}%,summary.ilike.%${x}%,entity_id.ilike.%${x}%`); }
  const { data: rows, count } = await q.order("occurred_at", { ascending: false }).range(from, to);
  return (
    <div>
      <PageHeader title={t("audit.title")} description={t("audit.subtitle")} />
      <FilterBar filters={[{ name: "entity", label: t("audit.entity"), options: ENTITIES.map((e) => ({ value: e, label: titleCase(e) })) }]} />
      <Card>
        <Table>
          <thead><tr><Th>{t("audit.time")}</Th><Th>{t("audit.actor")}</Th><Th>{t("audit.action")}</Th><Th className="hidden md:table-cell">{t("audit.entity")}</Th><Th className="hidden lg:table-cell">{t("audit.summary")}</Th></tr></thead>
          <tbody>
            {(rows ?? []).length === 0 && <EmptyRow colSpan={5}>{t("common.no_records")}</EmptyRow>}
            {(rows ?? []).map((r) => {
              const ref = (r.new_data as { ref_no?: string } | null)?.ref_no ?? (r.old_data as { ref_no?: string } | null)?.ref_no;
              return (
                <tr key={r.id} className="align-top hover:bg-surface-2/50">
                  <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(r.occurred_at)}</Td>
                  <Td className="text-xs">{r.actor_email ?? t("audit.system")}</Td>
                  <Td className="whitespace-nowrap font-mono text-xs">{r.action}</Td>
                  <Td className="hidden text-xs md:table-cell">{titleCase(r.entity_type)}{ref && <span className="block font-mono text-muted">{ref}</span>}</Td>
                  <Td className="hidden max-w-md text-xs text-muted lg:table-cell">{r.summary}{r.changed_fields?.length ? <span className="block">{t("audit.changed")}: {r.changed_fields.join(", ")}</span> : null}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} />
    </div>
  );
}
