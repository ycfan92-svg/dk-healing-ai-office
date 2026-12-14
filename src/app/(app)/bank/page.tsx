import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { getRefData, pageRange, PAGE_SIZE } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { cn, formatDate, pgSearch, titleCase } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { ExportButton, FilterBar, Pagination } from "@/components/filter-bar";
import { AccountToggle, AddAccount, AddTransaction, ImportCsv, Transfer, VoidTx } from "./bank-actions";

export const metadata = { title: "Bank & Cash" };

export default async function BankPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireCapability("bank.manage");
  const { t } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const { from, to, page } = pageRange(Number(sp.page));
  const [{ data: accounts }, ref] = await Promise.all([
    supabase.from("v_account_balances").select("*").order("is_active", { ascending: false }).order("name"),
    getRefData(),
  ]);
  let q = supabase.from("bank_transactions").select("*, financial_accounts(name, currency)", { count: "exact" });
  if (sp.account) q = q.eq("account_id", sp.account);
  if (sp.from) q = q.gte("transaction_date", sp.from);
  if (sp.to) q = q.lte("transaction_date", sp.to);
  if (sp.direction) q = q.eq("direction", sp.direction);
  if (sp.match) q = q.eq("match_status", sp.match);
  if (sp.void !== "1") q = q.eq("is_void", false);
  if (sp.q) { const x = pgSearch(sp.q); q = q.or(`description.ilike.%${x}%,reference.ilike.%${x}%,ref_no.ilike.%${x}%`); }
  const { data: rows, count } = await q.order("transaction_date", { ascending: false }).order("created_at", { ascending: false }).range(from, to);
  const active = (accounts ?? []).filter((a) => a.is_active);
  const accOpts = active.map((a) => ({ value: a.id!, label: `${a.name} (${a.currency})` }));

  return (
    <div>
      <PageHeader title={t("bank.title")} description={t("bank.subtitle")}
        actions={<>
          <ExportButton report="cash-flow" label={t("common.export_excel")} />
          <ImportCsv accounts={accOpts} />
          <Transfer accounts={accOpts} />
          <AddTransaction accounts={accOpts} />
          <AddAccount currencies={ref.currencies.map((c) => ({ value: c.code, label: c.code }))} />
        </>} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(accounts ?? []).length === 0 && <Card><CardBody className="text-sm text-muted">{t("bank.no_accounts")}</CardBody></Card>}
        {(accounts ?? []).map((a) => (
          <Card key={a.id} className={cn(!a.is_active && "opacity-60")}>
            <CardBody className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium">{a.name}</p>
                <Badge tone={a.account_type === "founder_advance" ? "gold" : "neutral"}>{t(`bank.type.${a.account_type}`)}</Badge>
              </div>
              <p className="text-xl font-semibold tabular">{formatMoney(a.current_balance, a.currency!)}</p>
              <div className="flex items-center justify-between text-xs text-muted">
                <span>{[a.bank_name ? `${a.bank_name}${a.account_number_last4 ? ` ··${a.account_number_last4}` : ""}` : null, `${t("bank.last_tx")}: ${formatDate(a.last_transaction_date)}`].filter(Boolean).join(" · ")}</span>
                <AccountToggle id={a.id!} active={!!a.is_active} />
              </div>
            </CardBody>
          </Card>
        ))}
      </div>
      <FilterBar filters={[
        { name: "account", label: t("bank.account"), options: (accounts ?? []).map((a) => ({ value: a.id!, label: a.name! })) },
        { name: "direction", label: t("bank.direction"), options: [{ value: "in", label: t("bank.money_in") }, { value: "out", label: t("bank.money_out") }] },
        { name: "match", label: t("bank.match"), options: ["unmatched", "matched", "ignored"].map((v) => ({ value: v, label: t(`bank.match.${v}`) })) },
        { name: "void", label: t("common.void"), options: [{ value: "1", label: t("rev.include_void") }] },
      ]} />
      <Card>
        <Table>
          <thead><tr><Th>{t("common.date")}</Th><Th className="hidden md:table-cell">{t("common.reference")}</Th><Th>{t("common.description")}</Th><Th className="hidden lg:table-cell">{t("bank.account")}</Th><Th align="right">{t("bank.money_in")}</Th><Th align="right">{t("bank.money_out")}</Th><Th className="hidden md:table-cell">{t("bank.source")}</Th><Th /></tr></thead>
          <tbody>
            {(rows ?? []).length === 0 && <EmptyRow colSpan={8}>{t("common.no_records")}</EmptyRow>}
            {(rows ?? []).map((r) => {
              const acc = r.financial_accounts as { name: string; currency: string } | null;
              return (
                <tr key={r.id} className={r.is_void ? "opacity-50" : "hover:bg-surface-2/50"}>
                  <Td className="whitespace-nowrap text-muted">{formatDate(r.transaction_date)}</Td>
                  <Td className="hidden whitespace-nowrap font-mono text-xs md:table-cell">{r.ref_no}</Td>
                  <Td>{r.description}{r.reference && <span className="block text-xs text-muted">{r.reference}</span>}{r.is_transfer && <Badge tone="info" className="mt-1">{t("bank.transfer")}</Badge>}{r.is_void && <Badge tone="danger" className="ml-1">{t("status.void")}</Badge>}</Td>
                  <Td className="hidden lg:table-cell">{acc?.name}</Td>
                  <Td align="right" className="text-success">{r.direction === "in" ? formatMoney(r.amount, acc?.currency) : ""}</Td>
                  <Td align="right">{r.direction === "out" ? formatMoney(r.amount, acc?.currency) : ""}</Td>
                  <Td className="hidden text-xs text-muted md:table-cell">{titleCase(r.source)}</Td>
                  <Td align="right">{!r.is_void && ["manual", "import", "transfer"].includes(r.source) && <VoidTx id={r.id} />}</Td>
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
