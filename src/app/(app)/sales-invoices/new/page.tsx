import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getRefData } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui/page-header";
import { InvoiceForm } from "../invoice-form";

export const metadata = { title: "New Invoice" };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  await requireCapability("invoices.manage");
  const { t } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const [ref, { data: customers }, { data: company }] = await Promise.all([
    getRefData(),
    supabase.from("customers").select("id, full_name, email, phone, billing_address, tin").eq("is_active", true).order("full_name").limit(1000),
    supabase.from("company_settings").select("invoice_payment_terms, default_tax_rate").eq("id", 1).single(),
  ]);
  const c = customers?.find((x) => x.id === sp.customer);
  return (
    <div>
      <PageHeader title={t("inv.new")} />
      <InvoiceForm customers={customers ?? []} units={ref.businessUnits.filter((u) => u.is_active)} currencies={ref.currencies} latestRates={ref.latestRates}
        defaults={{ payment_terms: company?.invoice_payment_terms ?? "", tax_rate: Number(company?.default_tax_rate ?? 0) }}
        initial={c ? { customer_id: c.id, customer_name: c.full_name, customer_email: c.email ?? "", customer_phone: c.phone ?? "", billing_address: c.billing_address ?? "", customer_tin: c.tin ?? "" } : undefined} />
    </div>
  );
}
