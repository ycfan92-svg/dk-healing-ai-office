import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { can, isFinance } from "@/lib/permissions";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, statusTone } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { DL } from "@/components/detail";
import { CustomerForm, CustomerToggle } from "../customer-actions";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireCapability("customers.view");
  const { t } = await getT();
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers").select("*").eq("id", id).single();
  if (!c) notFound();
  const { data: invoices } = await supabase.from("v_sales_invoices").select("id, ref_no, invoice_date, total, currency, balance_due, effective_status").eq("customer_id", id).order("invoice_date", { ascending: false }).limit(100);
  const manage = can(s.role, "customers.manage");
  return (
    <div className="space-y-4">
      <PageHeader title={<span className="flex items-center gap-3">{c.full_name}{!c.is_active && <Badge>{t("cust.inactive")}</Badge>}</span>} description={c.ref_no}
        actions={manage && <><CustomerForm id={id} c={c} label={t("common.edit")} /><CustomerToggle id={id} active={c.is_active} /></>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={t("nav.sales_invoices")} />
          <Table>
            <thead><tr><Th>{t("common.reference")}</Th><Th>{t("common.date")}</Th><Th align="right">{t("common.total")}</Th>{isFinance(s.role) && <Th align="right">{t("inv.balance_due")}</Th>}<Th>{t("common.status")}</Th></tr></thead>
            <tbody>
              {(invoices ?? []).length === 0 && <EmptyRow colSpan={5}>{t("common.no_records")}</EmptyRow>}
              {(invoices ?? []).map((i) => (
                <tr key={i.id}><Td><Link href={`/sales-invoices/${i.id}`} className="font-mono text-xs hover:text-gold">{i.ref_no}</Link></Td><Td className="text-muted">{formatDate(i.invoice_date)}</Td>
                  <Td align="right">{formatMoney(i.total, i.currency!)}</Td>{isFinance(s.role) && <Td align="right">{formatMoney(i.balance_due, i.currency!)}</Td>}<Td><Badge tone={statusTone(i.effective_status)}>{t(`status.${i.effective_status}`)}</Badge></Td></tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title={t("common.details")} />
          <CardBody>
            <DL cols={1} items={[
              { label: t("cust.company"), value: c.company_name ?? "—" }, { label: "Email", value: c.email ?? "—" }, { label: t("cust.phone"), value: c.phone ?? "—" },
              { label: t("cust.country"), value: c.country ?? "—" }, { label: t("common.language"), value: c.preferred_language ?? "—" },
              { label: t("inv.billing_address"), value: c.billing_address ?? "—" }, { label: "TIN", value: c.tin ?? "—" },
              { label: t("cust.membership"), value: c.membership_status ?? "—" }, { label: t("cust.referral"), value: c.referral_code ?? "—" }, { label: t("common.notes"), value: c.remarks ?? "—" },
            ]} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
