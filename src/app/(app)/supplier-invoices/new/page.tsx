import { requireCapability } from "@/lib/auth";
import { getRefData } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui/page-header";
import { SupplierForm } from "../supplier-form";

export default async function NewSupplierInvoicePage() {
  await requireCapability("supplier_invoices.manage");
  const { t } = await getT();
  const ref = await getRefData();
  return (
    <div>
      <PageHeader title={t("sup.new")} />
      <SupplierForm categories={ref.categories.filter((c) => c.is_active)} currencies={ref.currencies} latestRates={ref.latestRates} />
    </div>
  );
}
