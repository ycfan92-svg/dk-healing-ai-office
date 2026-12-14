import Link from "next/link";
import { Plus } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { pageRange, PAGE_SIZE } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { formatDate, pgSearch } from "@/lib/utils";
import { isFinance } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { ExportButton, FilterBar, Pagination } from "@/components/filter-bar";

export const metadata = { title: "Claims" };
const ALL = ["draft", "pending_approval", "approved", "sent_to_accountant", "processing_payment", "reimbursed", "closed", "rejected", "returned_for_amendment", "missing_documents", "cancelled"];

export default async function ClaimsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireCapability("claims.create");
  const { t } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const { from, to, page } = pageRange(Number(sp.page));
  let q = supabase.from("claims").select("id, ref_no, claimant_name, department, claim_type, period_start, period_end, total_amount, item_count, status, submitted_at, reimbursed_at, accounting_status", { count: "exact" });
  if (sp.q) { const x = pgSearch(sp.q); q = q.or(`ref_no.ilike.%${x}%,claimant_name.ilike.%${x}%,payment_reference.ilike.%${x}%`); }
  if (sp.status === "approved") q = q.in("status", ["approved", "sent_to_accountant", "processing_payment"]);
  else if (sp.status) q = q.eq("status", sp.status as "draft");
  if (sp.type) q = q.eq("claim_type", sp.type);
  if (sp.from) q = q.gte("period_end", sp.from);
  if (sp.to) q = q.lte("period_start", sp.to);
  if (!isFinance(s.role)) q = q.eq("claimant_id", s.userId);
  const { data: rows, count } = await q.order("created_at", { ascending: false }).range(from, to);

  return (
    <div>
      <PageHeader title={t("clm.title")} description={t("clm.subtitle")}
        actions={<><ExportButton report="claims" label={t("common.export_excel")} /><Button asChild size="sm"><Link href="/claims/new"><Plus />{t("clm.new")}</Link></Button></>} />
      <FilterBar filters={[
        { name: "status", label: t("common.status"), options: ALL.map((v) => ({ value: v, label: t(`status.${v}`) })) },
        { name: "type", label: t("clm.type"), options: [{ value: "reimbursement", label: t("clm.type.reimbursement") }, { value: "director_advance", label: t("clm.type.director_advance") }] },
      ]} />
      <Card>
        <Table>
          <thead><tr>
            <Th>{t("clm.ref")}</Th><Th>{t("clm.claimant")}</Th><Th className="hidden md:table-cell">{t("clm.period")}</Th><Th className="hidden lg:table-cell">{t("clm.type")}</Th>
            <Th align="right">{t("clm.total")}</Th><Th>{t("common.status")}</Th><Th className="hidden lg:table-cell">{t("clm.submission_date")}</Th>
          </tr></thead>
          <tbody>
            {(rows ?? []).length === 0 && <EmptyRow colSpan={7}>{t("common.no_records")}</EmptyRow>}
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="hover:bg-surface-2/50">
                <Td><Link href={`/claims/${r.id}`} className="font-mono text-xs font-medium hover:text-gold">{r.ref_no}</Link></Td>
                <Td>{r.claimant_name}<span className="block text-xs text-muted">{r.item_count} item(s)</span></Td>
                <Td className="hidden whitespace-nowrap text-muted md:table-cell">{r.period_start ? `${formatDate(r.period_start)} – ${formatDate(r.period_end)}` : "—"}</Td>
                <Td className="hidden lg:table-cell"><Badge tone={r.claim_type === "director_advance" ? "gold" : "neutral"}>{t(`clm.type.${r.claim_type}`)}</Badge></Td>
                <Td align="right" className="font-medium">{formatMoney(r.total_amount)}</Td>
                <Td><Badge tone={statusTone(r.status)}>{t(`status.${r.status}`)}</Badge></Td>
                <Td className="hidden text-muted lg:table-cell">{formatDate(r.submitted_at)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Pagination page={page} total={count ?? 0} pageSize={PAGE_SIZE} />
    </div>
  );
}
