import { notFound, redirect } from "next/navigation";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getRefData } from "@/lib/data";
import { PageHeader } from "@/components/ui/page-header";
import { InvoiceForm } from "../../invoice-form";

export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("invoices.manage");
  const { id } = await params;
  const supabase = await createClient();
  const { data: inv } = await supabase.from("sales_invoices").select("*").eq("id", id).single();
  if (!inv) notFound();
  if (inv.status !== "draft") redirect(`/sales-invoices/${id}`);
  const [ref, { data: items }, { data: customers }, { data: company }] = await Promise.all([
    getRefData(),
    supabase.from("sales_invoice_items").select("*").eq("invoice_id", id).order("position"),
    supabase.from("customers").select("id, full_name, email, phone, billing_address, tin").eq("is_active", true).order("full_name").limit(1000),
    supabase.from("company_settings").select("invoice_payment_terms, default_tax_rate").eq("id", 1).single(),
  ]);
  return (
    <div>
      <PageHeader title={`Edit ${inv.ref_no}`} />
      <InvoiceForm id={id} customers={customers ?? []} units={ref.businessUnits} currencies={ref.currencies} latestRates={ref.latestRates}
        defaults={{ payment_terms: company?.invoice_payment_terms ?? "", tax_rate: Number(company?.default_tax_rate ?? 0) }}
        initial={{
          customer_id: inv.customer_id ?? "", customer_name: inv.customer_name, customer_email: inv.customer_email ?? "", customer_phone: inv.customer_phone ?? "",
          billing_address: inv.billing_address ?? "", customer_tin: inv.customer_tin ?? "", business_unit_id: inv.business_unit_id ?? "", invoice_date: inv.invoice_date,
          due_date: inv.due_date, currency: inv.currency, exchange_rate: String(inv.exchange_rate), payment_terms: inv.payment_terms ?? "", payment_method: inv.payment_method ?? "",
          notes: inv.notes ?? "", items: (items ?? []).map((i) => ({ description: i.description, quantity: String(i.quantity), unit_price: String(i.unit_price), discount: String(i.discount), tax_rate: String(i.tax_rate) })),
        }} />
    </div>
  );
}
