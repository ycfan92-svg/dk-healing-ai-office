import Link from "next/link";
import { FileSpreadsheet, FileArchive } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import { formatDate, formatDateTime } from "@/lib/utils";
import { REPORT_KEYS } from "@/lib/exports/keys";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PeriodFilter } from "@/components/period-filter";

export const metadata = { title: "Export Centre" };

export default async function ExportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireCapability("reports.export");
  const { t } = await getT();
  const sp = await searchParams;
  const p = resolvePeriod(sp.period ?? "last_month", sp.from, sp.to);
  const qs = `period=custom&from=${p.from}&to=${p.to}`;
  const supabase = await createClient();
  const { data: subs } = await supabase.from("accountant_submissions").select("id, ref_no, title, period_start, period_end, package_generated_at, zip_path").not("zip_path", "is", null).order("created_at", { ascending: false }).limit(24);
  return (
    <div className="space-y-4">
      <PageHeader title={t("rep.title")} description={t("rep.subtitle")} actions={<PeriodFilter value={p.key} from={p.from} to={p.to} />} />
      <Card>
        <CardHeader title={t("rep.reports")} description={`${formatDate(p.from)} – ${formatDate(p.to)}`} />
        <CardBody className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {REPORT_KEYS.map((k) => (
            <a key={k} href={`/api/exports/${k}?${qs}`} className="flex items-center gap-3 rounded-xl border border-border p-3 text-sm hover:border-gold/60 hover:bg-surface-2">
              <FileSpreadsheet className="size-5 shrink-0 text-gold" />
              <span><span className="block font-medium">{t(`rep.r.${k}`)}</span><span className="text-xs text-muted">.xlsx</span></span>
            </a>
          ))}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("rep.monthly_package")} description={t("rep.monthly_desc")}
          action={can(s.role, "accountant.send") && <Button asChild size="sm"><Link href="/accountant/send">{t("acc.generate")}</Link></Button>} />
        <CardBody className="space-y-2">
          {(subs ?? []).length === 0 && <p className="text-sm text-muted">{t("rep.no_packages")}</p>}
          {(subs ?? []).map((x) => (
            <div key={x.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3 text-sm">
              <FileArchive className="size-5 text-gold" />
              <Link href={`/accountant/submissions/${x.id}`} className="font-medium hover:text-gold">{x.title}</Link>
              <span className="text-xs text-muted">{x.ref_no} · {x.period_start ? `${formatDate(x.period_start)} – ${formatDate(x.period_end)}` : ""} · {formatDateTime(x.package_generated_at)}</span>
              <span className="ml-auto flex gap-2">
                <Button asChild size="sm" variant="outline"><a href={`/api/accountant/submissions/${x.id}/excel`}>Excel</a></Button>
                <Button asChild size="sm"><a href={`/api/accountant/submissions/${x.id}/zip`}>ZIP</a></Button>
              </span>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
