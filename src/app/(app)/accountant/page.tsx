import Link from "next/link";
import { Send } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { can, isFinance } from "@/lib/permissions";
import { formatMoney, num } from "@/lib/money";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { RequestRow } from "./request-row";

export const metadata = { title: "Accountant Portal" };
const OPEN = ["pending_review", "query", "missing_documents"] as const;

export default async function AccountantPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireCapability("accountant.portal");
  const { t } = await getT();
  const sp = await searchParams;
  const tab = sp.tab === "review" || sp.tab === "requests" ? sp.tab : "packages";
  const supabase = await createClient();
  const fin = isFinance(s.role);

  const [subs, reqs, ex, cl, si, su, inc] = await Promise.all([
    supabase.from("accountant_submissions").select("id, ref_no, title, scope_type, period_start, period_end, status, sent_at, summary, delivery_methods").order("created_at", { ascending: false }).limit(100),
    supabase.from("accountant_requests").select("*, profiles:requested_by(full_name)").order("created_at", { ascending: false }).limit(200),
    supabase.from("expenses").select("id, ref_no, transaction_date, vendor_name, amount_myr, accounting_status").in("accounting_status", [...OPEN]).neq("status", "void").order("transaction_date").limit(200),
    supabase.from("claims").select("id, ref_no, period_end, claimant_name, total_amount, accounting_status").in("accounting_status", [...OPEN]).order("period_end").limit(200),
    supabase.from("sales_invoices").select("id, ref_no, invoice_date, customer_name, total_myr, accounting_status").in("accounting_status", [...OPEN]).order("invoice_date").limit(200),
    supabase.from("supplier_invoices").select("id, ref_no, invoice_date, supplier_name, total_myr, accounting_status").in("accounting_status", [...OPEN]).order("invoice_date").limit(200),
    supabase.from("income_records").select("id, ref_no, income_date, customer_name, amount_myr, accounting_status").in("accounting_status", [...OPEN]).order("income_date").limit(200),
  ]);
  const queue = [
    ...(ex.data ?? []).map((r) => ({ type: "expense", href: `/expenses/${r.id}`, ref: r.ref_no, date: r.transaction_date, party: r.vendor_name, amount: num(r.amount_myr), status: r.accounting_status })),
    ...(cl.data ?? []).map((r) => ({ type: "claim", href: `/claims/${r.id}`, ref: r.ref_no, date: r.period_end, party: r.claimant_name, amount: num(r.total_amount), status: r.accounting_status })),
    ...(si.data ?? []).map((r) => ({ type: "sales_invoice", href: `/sales-invoices/${r.id}`, ref: r.ref_no, date: r.invoice_date, party: r.customer_name, amount: num(r.total_myr), status: r.accounting_status })),
    ...(su.data ?? []).map((r) => ({ type: "supplier_invoice", href: `/supplier-invoices/${r.id}`, ref: r.ref_no, date: r.invoice_date, party: r.supplier_name, amount: num(r.total_myr), status: r.accounting_status })),
    ...(inc.data ?? []).map((r) => ({ type: "income", href: `/revenue?q=${encodeURIComponent(r.ref_no ?? "")}`, ref: r.ref_no, date: r.income_date, party: r.customer_name, amount: num(r.amount_myr), status: r.accounting_status })),
  ].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  const requests = reqs.data ?? [];
  const openReq = requests.filter((r) => r.status !== "resolved").length;

  const tabs = [
    { key: "packages", label: t("acc.packages"), n: (subs.data ?? []).length },
    { key: "review", label: t("acc.review_queue"), n: queue.length },
    { key: "requests", label: t("acc.requests"), n: openReq },
  ];

  return (
    <div>
      <PageHeader title={t("acc.title")} description={fin ? t("acc.subtitle") : t("acc.subtitle_accountant")}
        actions={can(s.role, "accountant.send") && <Button asChild size="sm"><Link href="/accountant/send"><Send />{t("acc.send")}</Link></Button>} />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((x) => (
          <Link key={x.key} href={`/accountant?tab=${x.key}`} className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm", tab === x.key ? "border-gold font-medium text-foreground" : "border-transparent text-muted hover:text-foreground")}>
            {x.label} <span className="ml-1 rounded-full bg-surface-2 px-1.5 text-xs">{x.n}</span>
          </Link>
        ))}
      </div>

      {tab === "packages" && (
        <Card>
          <Table>
            <thead><tr><Th>{t("common.reference")}</Th><Th>{t("acc.package_title")}</Th><Th className="hidden md:table-cell">{t("acc.period")}</Th><Th className="hidden md:table-cell">{t("acc.records")}</Th><Th>{t("common.status")}</Th><Th className="hidden lg:table-cell">{t("acc.sent_at")}</Th></tr></thead>
            <tbody>
              {(subs.data ?? []).length === 0 && <EmptyRow colSpan={6}>{fin ? t("acc.no_packages_finance") : t("acc.no_packages")}</EmptyRow>}
              {(subs.data ?? []).map((r) => {
                const counts = ((r.summary as { counts?: Record<string, number> } | null)?.counts) ?? {};
                const total = Object.values(counts).reduce((a, b) => a + b, 0);
                return (
                  <tr key={r.id} className="hover:bg-surface-2/50">
                    <Td><Link href={`/accountant/submissions/${r.id}`} className="font-mono text-xs font-medium hover:text-gold">{r.ref_no}</Link></Td>
                    <Td>{r.title}</Td>
                    <Td className="hidden whitespace-nowrap text-muted md:table-cell">{r.period_start ? `${formatDate(r.period_start)} – ${formatDate(r.period_end)}` : t("acc.scope.selection")}</Td>
                    <Td className="hidden md:table-cell">{total}</Td>
                    <Td><Badge tone={statusTone(r.status)}>{t(`status.${r.status}`)}</Badge></Td>
                    <Td className="hidden text-muted lg:table-cell">{formatDateTime(r.sent_at)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      {tab === "review" && (
        <Card>
          <Table>
            <thead><tr><Th>{t("acc.record_type")}</Th><Th>{t("common.reference")}</Th><Th className="hidden md:table-cell">{t("common.date")}</Th><Th className="hidden sm:table-cell">{t("acc.party")}</Th><Th align="right">MYR</Th><Th>{t("exp.accounting_status")}</Th></tr></thead>
            <tbody>
              {queue.length === 0 && <EmptyRow colSpan={6}>{t("acc.queue_empty")}</EmptyRow>}
              {queue.map((r) => (
                <tr key={r.type + r.ref} className="hover:bg-surface-2/50">
                  <Td className="text-muted">{t(`acc.type.${r.type}`)}</Td>
                  <Td><Link href={r.href} className="whitespace-nowrap font-mono text-xs font-medium hover:text-gold">{r.ref}</Link></Td>
                  <Td className="hidden whitespace-nowrap text-muted md:table-cell">{formatDate(r.date)}</Td>
                  <Td className="hidden sm:table-cell">{r.party}</Td>
                  <Td align="right">{formatMoney(r.amount)}</Td>
                  <Td><Badge tone={statusTone(r.status)}>{t(`status.${r.status}`)}</Badge></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      {tab === "requests" && (
        <div className="space-y-3">
          {requests.length === 0 && <Card><CardBody className="text-sm text-muted">{t("acc.no_requests")}</CardBody></Card>}
          {requests.map((r) => (
            <RequestRow key={r.id} canRespond={fin} canResolve={fin || r.requested_by === s.userId}
              r={{ id: r.id, entity_type: r.entity_type, entity_id: r.entity_id, entity_ref: r.entity_ref, request_type: r.request_type, message: r.message, status: r.status, response: r.response, created_at: r.created_at, by: (r.profiles as { full_name: string } | null)?.full_name ?? "" }} />
          ))}
        </div>
      )}
    </div>
  );
}
