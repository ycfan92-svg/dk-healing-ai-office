import Link from "next/link";
import { CheckCircle2, Circle, AlertTriangle } from "lucide-react";
import { endOfMonth, format, parseISO, subMonths } from "date-fns";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { myToday } from "@/lib/periods";
import { formatDateTime } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { MonthPicker } from "./month-picker";

export const metadata = { title: "Monthly Closing" };

/** A live checklist for closing a month. Every item is computed from the records — nothing is ticked by hand. */
export default async function ClosingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireCapability("accountant.send");
  const { t } = await getT();
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : format(subMonths(myToday(), 1), "yyyy-MM");
  const from = `${month}-01`;
  const to = format(endOfMonth(parseISO(from)), "yyyy-MM-dd");
  const supabase = await createClient();
  const head = { count: "exact" as const, head: true };
  const [pendingExp, pendingClaims, missing, unmatched, unsent, rates, subs] = await Promise.all([
    supabase.from("expenses").select("id", head).in("status", ["draft", "pending_approval"]).gte("transaction_date", from).lte("transaction_date", to),
    supabase.from("claims").select("id", head).in("status", ["pending_approval", "returned_for_amendment", "missing_documents"]).gte("period_end", from).lte("period_end", to),
    supabase.from("expenses").select("id", head).eq("receipt_missing", true).not("status", "in", "(void,rejected)").gte("transaction_date", from).lte("transaction_date", to),
    supabase.from("bank_transactions").select("id", head).eq("match_status", "unmatched").eq("is_void", false).gte("transaction_date", from).lte("transaction_date", to),
    supabase.from("expenses").select("id", head).eq("status", "approved").eq("accounting_status", "not_sent").gte("transaction_date", from).lte("transaction_date", to),
    supabase.from("expenses").select("id", head).neq("currency", "MYR").eq("exchange_rate", 1).neq("status", "void").gte("transaction_date", from).lte("transaction_date", to),
    supabase.from("accountant_submissions").select("id, ref_no, status, sent_at").eq("scope_type", "month").eq("period_start", from).neq("status", "cancelled").order("created_at", { ascending: false }),
  ]);
  const sent = (subs.data ?? [])[0];
  const items = [
    { key: "close.approve_expenses", n: pendingExp.count ?? 0, href: `/expenses?status=pending_approval&from=${from}&to=${to}` },
    { key: "close.approve_claims", n: pendingClaims.count ?? 0, href: `/claims?status=pending_approval` },
    { key: "close.missing_receipts", n: missing.count ?? 0, href: `/expenses?receipt=missing&from=${from}&to=${to}`, warn: true },
    { key: "close.fx_check", n: rates.count ?? 0, href: `/expenses?from=${from}&to=${to}`, warn: true },
    { key: "close.bank_unmatched", n: unmatched.count ?? 0, href: `/bank?match=unmatched&from=${from}&to=${to}`, warn: true },
    { key: "close.unsent", n: unsent.count ?? 0, href: "/accountant/send" },
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={t("close.title")} description={t("close.subtitle")} actions={<MonthPicker value={month} />} />
      <Card>
        <CardHeader title={format(parseISO(from), "MMMM yyyy")} />
        <CardBody className="divide-y divide-border p-0">
          {items.map((i) => (
            <Link key={i.key} href={i.href} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-surface-2/60">
              {i.n === 0 ? <CheckCircle2 className="size-5 text-success" /> : i.warn ? <AlertTriangle className="size-5 text-warning" /> : <Circle className="size-5 text-muted" />}
              <span className="flex-1">{t(i.key)}</span>
              <span className={i.n ? "font-semibold" : "text-muted"}>{i.n === 0 ? t("close.done") : i.n}</span>
            </Link>
          ))}
          <div className="flex items-center gap-3 px-4 py-3 text-sm">
            {sent ? <CheckCircle2 className="size-5 text-success" /> : <Circle className="size-5 text-muted" />}
            <span className="flex-1">{t("close.package")}</span>
            {sent ? <Link href={`/accountant/submissions/${sent.id}`} className="text-gold">{sent.ref_no} · {formatDateTime(sent.sent_at)}</Link>
              : <Button asChild size="sm"><Link href="/accountant/send">{t("acc.send")}</Link></Button>}
          </div>
        </CardBody>
      </Card>
      <p className="text-xs text-muted">{t("close.note")}</p>
    </div>
  );
}
