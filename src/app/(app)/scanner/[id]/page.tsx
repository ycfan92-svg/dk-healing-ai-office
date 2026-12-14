import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getAccounts, getPeople, getRefData } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { isFinance } from "@/lib/permissions";
import { formatMoney } from "@/lib/money";
import { titleCase } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExpenseForm } from "../../expenses/expense-form";
import { ScanActions } from "./scan-actions";
import type { ReceiptExtraction } from "@/lib/ocr";

const FIELD_MAP: Record<string, string> = {
  merchant_name: "vendor_name", total_amount: "original_amount", tax_amount: "tax_amount", transaction_date: "transaction_date",
  currency: "currency", receipt_number: "receipt_number", invoice_number: "invoice_number", payment_method: "payment_method",
};

export default async function ScanReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireCapability("expenses.create");
  const { t } = await getT();
  const supabase = await createClient();
  const { data: scan } = await supabase.from("receipt_scans").select("*, attachments(*)").eq("id", id).single();
  if (!scan) notFound();
  const fin = isFinance(s.role);
  const [ref, people, accounts] = await Promise.all([getRefData(), fin ? getPeople() : Promise.resolve([]), fin ? getAccounts() : Promise.resolve([])]);
  const x = (scan.extracted ?? null) as ReceiptExtraction | null;
  const uncertain = (scan.uncertain_fields ?? []).map((f) => FIELD_MAP[f]).filter(Boolean);
  if (!x?.suggested_category) uncertain.push("category_id");
  const currency = x?.currency && ref.currencies.some((c) => c.code === x.currency) ? x.currency : "MYR";
  const rate = currency === "MYR" ? 1 : ref.latestRates[currency]?.rate;
  const dups = (Array.isArray(scan.duplicate_candidates) ? scan.duplicate_candidates : []) as { expense_id: string; ref_no: string; vendor_name: string; transaction_date: string; original_amount: number; currency: string; reasons: string[] }[];
  const att = scan.attachments!;
  const isImage = att.mime_type.startsWith("image/") || !!att.processed_path;

  return (
    <div className="space-y-4">
      <PageHeader title={t("scan.review")} description={t("scan.no_guess")} actions={<ScanActions id={id} status={scan.status} />} />
      {scan.status === "confirmed" && scan.expense_id && <p className="rounded-lg bg-success-soft px-4 py-3 text-sm text-success">✓ <Link className="underline" href={`/expenses/${scan.expense_id}`}>{t("status.confirmed")}</Link></p>}
      {scan.error && <p className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">{scan.error}</p>}
      {dups.length > 0 && (
        <div className="rounded-lg border border-danger/30 bg-danger-soft/50 px-4 py-3 text-sm">
          <p className="mb-1 flex items-center gap-2 font-medium text-danger"><AlertTriangle className="size-4" />{t("exp.duplicate_warning")}</p>
          {dups.map((d) => <p key={d.expense_id}><Link className="font-mono underline" href={`/expenses/${d.expense_id}`} target="_blank">{d.ref_no}</Link> · {d.vendor_name} · {d.transaction_date} · {formatMoney(d.original_amount, d.currency)} · <span className="text-muted">{d.reasons.map(titleCase).join(", ")}</span></p>)}
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className="self-start xl:sticky xl:top-20">
          <CardHeader title={att.file_name} action={<a href={`/api/files/${att.id}?download=1`} className="text-xs text-gold">{t("common.download")}</a>} />
          <CardBody>
            {isImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/files/${att.id}${att.processed_path ? "?processed=1" : ""}`} alt={att.file_name} className="mx-auto max-h-[70vh] rounded-lg border border-border" />
            ) : (
              <iframe src={`/api/files/${att.id}`} className="h-[70vh] w-full rounded-lg border border-border" title="Receipt" />
            )}
            {x?.items?.length ? (
              <div className="mt-4">
                <p className="mb-2 text-xs font-medium text-muted">{t("scan.items")}</p>
                <ul className="space-y-1 text-xs">
                  {x.items.map((i, k) => <li key={k} className="flex justify-between gap-3"><span>{i.quantity ? `${i.quantity}× ` : ""}{i.description}</span><span className="tabular">{i.amount ?? "—"}</span></li>)}
                </ul>
              </div>
            ) : null}
            {uncertain.length > 0 && <p className="mt-4 flex flex-wrap gap-1 text-xs"><span className="text-warning">{t("scan.uncertain")}:</span>{(scan.uncertain_fields ?? []).map((f) => <Badge key={f} tone="warning">{titleCase(f)}</Badge>)}</p>}
          </CardBody>
        </Card>
        {scan.status !== "confirmed" && scan.status !== "discarded" && (
          <ExpenseForm mode="create" scanId={id} isFinance={fin} userId={s.userId} uncertain={uncertain}
            refData={{ categories: ref.categories, currencies: ref.currencies, latestRates: ref.latestRates, people: people.filter((p) => p.is_active), accounts }}
            initial={{
              transaction_date: x?.transaction_date ?? "", vendor_name: x?.merchant_name ?? "", category_id: scan.suggested_category_id ?? "",
              description: x?.suggested_description ?? "", currency, original_amount: x?.total_amount != null ? String(x.total_amount) : "",
              exchange_rate: rate ? String(rate) : "", tax_amount: x?.tax_amount != null ? String(x.tax_amount) : "0",
              receipt_number: x?.receipt_number ?? "", invoice_number: x?.invoice_number ?? "", payment_method: x?.payment_method ?? "",
            }} />
        )}
      </div>
    </div>
  );
}
