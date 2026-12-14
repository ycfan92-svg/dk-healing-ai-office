import Link from "next/link";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { ocrConfigured } from "@/lib/ocr";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { ScanUploader } from "./scan-uploader";

export const metadata = { title: "Receipt Scanner" };

export default async function ScannerPage() {
  const s = await requireCapability("expenses.create");
  const { t } = await getT();
  const supabase = await createClient();
  const { data: scans } = await supabase
    .from("receipt_scans")
    .select("id, status, extracted, uncertain_fields, error, created_at, duplicate_candidates, attachment_id, expense_id, attachments(file_name, processed_path, mime_type)")
    .eq("created_by", s.userId)
    .in("status", ["uploaded", "processing", "needs_review", "failed"])
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <PageHeader title={t("scan.title")} description={t("scan.subtitle")} />
      {!ocrConfigured() && <p className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">{t("scan.ai_off")}</p>}
      <ScanUploader />
      <Card>
        <CardHeader title={t("scan.queue")} description={t("scan.no_guess")} />
        <CardBody className="p-0">
          {(scans ?? []).length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">{t("common.no_records")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {(scans ?? []).map((sc) => {
                const x = (sc.extracted ?? {}) as { merchant_name?: string; total_amount?: number; currency?: string; transaction_date?: string };
                const dupCount = Array.isArray(sc.duplicate_candidates) ? sc.duplicate_candidates.length : 0;
                return (
                  <li key={sc.id}>
                    <Link href={`/scanner/${sc.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-surface-2/60">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {sc.attachments?.mime_type?.startsWith("image/") ? <img src={`/api/files/${sc.attachment_id}${sc.attachments?.processed_path ? "?processed=1" : ""}`} alt="" className="size-12 rounded-md border border-border object-cover" />
                        : <span className="grid size-12 place-items-center rounded-md bg-surface-2 text-[10px] text-muted">PDF</span>}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{x.merchant_name ?? sc.attachments?.file_name}</p>
                        <p className="text-xs text-muted">{x.transaction_date ?? "—"} · {x.total_amount != null ? formatMoney(x.total_amount, x.currency ?? "MYR") : "—"} · {formatDateTime(sc.created_at)}</p>
                        {sc.error && <p className="text-xs text-danger">{sc.error}</p>}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <Badge tone={statusTone(sc.status)}>{t(`status.${sc.status}`)}</Badge>
                        {(sc.uncertain_fields ?? []).length > 0 && <Badge tone="warning">{sc.uncertain_fields.length} {t("scan.uncertain").split(" ")[0]}</Badge>}
                        {dupCount > 0 && <Badge tone="danger">{t("exp.duplicate_warning")}</Badge>}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
