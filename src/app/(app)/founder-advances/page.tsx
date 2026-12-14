import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { formatMoney, num } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { ExportButton, FilterBar } from "@/components/filter-bar";

export const metadata = { title: "Founder Advances" };

export default async function FounderAdvancesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireCapability("expenses.view_all");
  const { t } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: directors } = await supabase.from("profiles").select("id, full_name").eq("is_director", true).order("full_name");
  const ids = (directors ?? []).map((d) => d.id);
  let q = supabase.from("v_expenses").select("id, ref_no, transaction_date, vendor_name, description, amount_myr, status, paid_by, paid_by_name, claim_id, claim_ref, claim_status, reimbursement_state")
    .eq("funding_source", "personal").in("status", ["approved", "pending_approval", "draft"]).in("paid_by", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  if (sp.director) q = q.eq("paid_by", sp.director);
  if (sp.from) q = q.gte("transaction_date", sp.from);
  if (sp.to) q = q.lte("transaction_date", sp.to);
  if (sp.state === "outstanding") q = q.neq("reimbursement_state", "reimbursed");
  if (sp.state === "repaid") q = q.eq("reimbursement_state", "reimbursed");
  const { data: rows } = await q.order("transaction_date", { ascending: false }).limit(1000);
  const list = rows ?? [];
  const outstanding = list.filter((r) => r.reimbursement_state !== "reimbursed" && r.status === "approved").reduce((a, r) => a + num(r.amount_myr), 0);
  const pending = list.filter((r) => r.status !== "approved").reduce((a, r) => a + num(r.amount_myr), 0);
  const repaid = list.filter((r) => r.reimbursement_state === "reimbursed").reduce((a, r) => a + num(r.amount_myr), 0);
  const perDirector = (directors ?? []).map((d) => ({ name: d.full_name, amount: list.filter((r) => r.paid_by === d.id && r.reimbursement_state !== "reimbursed" && r.status === "approved").reduce((a, r) => a + num(r.amount_myr), 0) }));

  return (
    <div>
      <PageHeader title={t("fa.title")} description={t("fa.subtitle")} actions={<ExportButton report="founder-advances" label={t("common.export_excel")} />} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label={t("fa.outstanding")} value={formatMoney(outstanding)} sub={perDirector.filter((p) => p.amount).map((p) => `${p.name}: ${formatMoney(p.amount)}`).join(" · ") || undefined} />
        <Stat label={t("fa.pending")} value={formatMoney(pending)} />
        <Stat label={t("fa.repaid")} value={formatMoney(repaid)} />
      </div>
      <p className="mb-4 text-xs text-muted">{t("fa.note")}</p>
      <FilterBar search={false} filters={[
        { name: "director", label: t("fa.director"), options: (directors ?? []).map((d) => ({ value: d.id, label: d.full_name })) },
        { name: "state", label: t("common.status"), options: [{ value: "outstanding", label: t("fa.outstanding") }, { value: "repaid", label: t("fa.repaid") }] },
      ]} />
      <Card>
        <Table>
          <thead><tr><Th>{t("common.reference")}</Th><Th>{t("common.date")}</Th><Th>{t("fa.director")}</Th><Th className="hidden md:table-cell">{t("exp.vendor")}</Th><Th align="right">MYR</Th><Th>{t("common.status")}</Th><Th className="hidden md:table-cell">{t("nav.claims")}</Th></tr></thead>
          <tbody>
            {list.length === 0 && <EmptyRow colSpan={7}>{ids.length ? t("common.no_records") : t("fa.no_directors")}</EmptyRow>}
            {list.map((r) => (
              <tr key={r.id} className="hover:bg-surface-2/50">
                <Td><Link href={`/expenses/${r.id}`} className="whitespace-nowrap font-mono text-xs font-medium hover:text-gold">{r.ref_no}</Link></Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(r.transaction_date)}</Td>
                <Td>{r.paid_by_name}</Td>
                <Td className="hidden md:table-cell">{r.vendor_name}</Td>
                <Td align="right" className="font-medium">{formatMoney(r.amount_myr)}</Td>
                <Td><Badge tone={r.reimbursement_state === "reimbursed" ? "success" : r.status === "approved" ? "warning" : "neutral"}>{r.reimbursement_state === "reimbursed" ? t("fa.repaid") : r.status === "approved" ? t("fa.owed") : t(`status.${r.status}`)}</Badge></Td>
                <Td className="hidden md:table-cell">{r.claim_id ? <Link href={`/claims/${r.claim_id}`} className="font-mono text-xs hover:text-gold">{r.claim_ref} <Badge tone={statusTone(r.claim_status)}>{t(`status.${r.claim_status}`)}</Badge></Link> : <span className="text-xs text-muted">{t("fa.not_claimed")}</span>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
