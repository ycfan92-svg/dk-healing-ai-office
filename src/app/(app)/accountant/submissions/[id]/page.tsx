import Link from "next/link";
import { notFound } from "next/navigation";
import { FileSpreadsheet, FileArchive } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { can, isFinance } from "@/lib/permissions";
import { formatMoney, num } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { DL } from "@/components/detail";
import { RequestRow } from "../../request-row";
import { SubmissionActions, SecureLinks } from "./submission-actions";

const HREF: Record<string, string> = { expense: "/expenses", claim: "/claims", sales_invoice: "/sales-invoices", supplier_invoice: "/supplier-invoices" };

export default async function SubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireCapability("accountant.portal");
  const { t } = await getT();
  const supabase = await createClient();
  const { data: sub } = await supabase.from("accountant_submissions").select("*").eq("id", id).single();
  if (!sub) notFound();
  const fin = isFinance(s.role);
  const { data: items } = await supabase.from("accountant_submission_items").select("entity_type, entity_id").eq("submission_id", id);
  const ids = (k: string) => { const a = (items ?? []).filter((i) => i.entity_type === k).map((i) => i.entity_id); return a.length ? a : ["00000000-0000-0000-0000-000000000000"]; };
  const [ex, cl, si, su, inc, bt, reqs, links, profiles] = await Promise.all([
    supabase.from("expenses").select("id, ref_no, transaction_date, vendor_name, amount_myr, accounting_status, receipt_missing").in("id", ids("expense")).order("transaction_date"),
    supabase.from("claims").select("id, ref_no, period_end, claimant_name, total_amount, accounting_status").in("id", ids("claim")),
    supabase.from("sales_invoices").select("id, ref_no, invoice_date, customer_name, total_myr, accounting_status").in("id", ids("sales_invoice")),
    supabase.from("supplier_invoices").select("id, ref_no, invoice_date, supplier_name, total_myr, accounting_status").in("id", ids("supplier_invoice")),
    supabase.from("income_records").select("id, ref_no, income_date, customer_name, amount_myr, accounting_status").in("id", ids("income")),
    supabase.from("bank_transactions").select("id", { count: "exact", head: true }).in("id", ids("bank_transaction")),
    supabase.from("accountant_requests").select("*, profiles:requested_by(full_name)").eq("submission_id", id).order("created_at", { ascending: false }),
    fin ? supabase.from("secure_links").select("id, expires_at, download_count, max_downloads, revoked_at, created_at").eq("submission_id", id).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    supabase.from("profiles").select("id, full_name, email").in("id", sub.recipient_ids.length ? sub.recipient_ids : ["00000000-0000-0000-0000-000000000000"]),
  ]);
  const rows = [
    ...(ex.data ?? []).map((r) => ({ type: "expense", id: r.id, ref: r.ref_no, date: r.transaction_date, party: r.vendor_name, amount: num(r.amount_myr), st: r.accounting_status, flag: r.receipt_missing })),
    ...(cl.data ?? []).map((r) => ({ type: "claim", id: r.id, ref: r.ref_no, date: r.period_end, party: r.claimant_name, amount: num(r.total_amount), st: r.accounting_status, flag: false })),
    ...(si.data ?? []).map((r) => ({ type: "sales_invoice", id: r.id, ref: r.ref_no, date: r.invoice_date, party: r.customer_name, amount: num(r.total_myr), st: r.accounting_status, flag: false })),
    ...(su.data ?? []).map((r) => ({ type: "supplier_invoice", id: r.id, ref: r.ref_no, date: r.invoice_date, party: r.supplier_name, amount: num(r.total_myr), st: r.accounting_status, flag: false })),
    ...(inc.data ?? []).map((r) => ({ type: "income", id: r.id, ref: r.ref_no, date: r.income_date, party: r.customer_name, amount: num(r.amount_myr), st: r.accounting_status, flag: false })),
  ];
  const missing = ((sub.summary as { missing?: string[] } | null)?.missing) ?? [];
  const isRecipient = s.role === "accountant" && sub.recipient_ids.includes(s.userId);

  return (
    <div className="space-y-4">
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3"><span className="font-mono">{sub.ref_no}</span><Badge tone={statusTone(sub.status)}>{t(`status.${sub.status}`)}</Badge></span>}
        description={sub.title}
        actions={<>
          {sub.excel_path && <Button asChild variant="outline" size="sm"><a href={`/api/accountant/submissions/${id}/excel`}><FileSpreadsheet />Excel</a></Button>}
          {sub.zip_path && <Button asChild size="sm"><a href={`/api/accountant/submissions/${id}/zip`}><FileArchive />ZIP</a></Button>}
          <SubmissionActions id={id} status={sub.status} canUpdate={fin || isRecipient} canManage={can(s.role, "accountant.send")} canRequest={can(s.role, "accountant.review")} />
        </>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title={t("acc.records")} description={`${rows.length + (bt.count ?? 0)} · ${t("acc.type.bank_transaction")}: ${bt.count ?? 0}`} />
            <Table>
              <thead><tr><Th>{t("acc.record_type")}</Th><Th>{t("common.reference")}</Th><Th className="hidden md:table-cell">{t("common.date")}</Th><Th className="hidden sm:table-cell">{t("acc.party")}</Th><Th align="right">MYR</Th><Th>{t("exp.accounting_status")}</Th></tr></thead>
              <tbody>
                {rows.length === 0 && <EmptyRow colSpan={6}>{t("common.no_records")}</EmptyRow>}
                {rows.map((r) => (
                  <tr key={r.type + r.id} className="hover:bg-surface-2/50">
                    <Td className="text-muted">{t(`acc.type.${r.type}`)}</Td>
                    <Td>{HREF[r.type] ? <Link href={`${HREF[r.type]}/${r.id}`} className="whitespace-nowrap font-mono text-xs font-medium hover:text-gold">{r.ref}</Link> : <span className="font-mono text-xs">{r.ref}</span>}{r.flag && <Badge tone="warning" className="ml-2">{t("exp.missing_receipt")}</Badge>}</Td>
                    <Td className="hidden whitespace-nowrap text-muted md:table-cell">{formatDate(r.date)}</Td>
                    <Td className="hidden sm:table-cell">{r.party}</Td>
                    <Td align="right">{formatMoney(r.amount)}</Td>
                    <Td><Badge tone={statusTone(r.st)}>{t(`status.${r.st}`)}</Badge></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <Card>
            <CardHeader title={t("acc.requests")} />
            <CardBody className="space-y-3">
              {(reqs.data ?? []).length === 0 && <p className="text-sm text-muted">{t("acc.no_requests")}</p>}
              {(reqs.data ?? []).map((r) => (
                <RequestRow key={r.id} canRespond={fin} canResolve={fin || r.requested_by === s.userId}
                  r={{ id: r.id, entity_type: r.entity_type, entity_id: r.entity_id, entity_ref: r.entity_ref, request_type: r.request_type, message: r.message, status: r.status, response: r.response, created_at: r.created_at, by: (r.profiles as { full_name: string } | null)?.full_name ?? "" }} />
              ))}
            </CardBody>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title={t("common.details")} />
            <CardBody>
              <DL cols={1} items={[
                { label: t("acc.period"), value: sub.period_start ? `${formatDate(sub.period_start)} – ${formatDate(sub.period_end)}` : t("acc.scope.selection") },
                { label: t("acc.sent_at"), value: formatDateTime(sub.sent_at) },
                { label: t("acc.recipients"), value: [...(profiles.data ?? []).map((p) => p.full_name), ...sub.recipient_emails].join(", ") || "—" },
                { label: t("acc.methods"), value: sub.delivery_methods.map((m) => t(`acc.method.${m}`)).join(" · ") },
                { label: t("acc.message"), value: sub.message ?? "—" },
                { label: t("acc.generated_at"), value: formatDateTime(sub.package_generated_at) },
                { label: t("acc.acknowledged_at"), value: formatDateTime(sub.acknowledged_at) },
                { label: t("acc.completed_at"), value: formatDateTime(sub.completed_at) },
              ]} />
            </CardBody>
          </Card>
          {missing.length > 0 && (
            <Card>
              <CardHeader title={t("acc.attention")} />
              <CardBody><ul className="list-disc space-y-1 pl-4 text-xs text-warning">{missing.map((m) => <li key={m}>{m}</li>)}</ul></CardBody>
            </Card>
          )}
          {fin && <SecureLinks id={id} links={(links.data ?? []) as { id: string; expires_at: string; download_count: number; max_downloads: number; revoked_at: string | null; created_at: string }[]} />}
        </div>
      </div>
    </div>
  );
}
