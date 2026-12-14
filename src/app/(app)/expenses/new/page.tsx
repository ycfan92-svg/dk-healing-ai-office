import { requireCapability } from "@/lib/auth";
import { getAccounts, getPeople, getRefData } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { isFinance } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { ExpenseForm } from "../expense-form";

export const metadata = { title: "Add Expense" };

export default async function NewExpensePage() {
  const s = await requireCapability("expenses.create");
  const { t } = await getT();
  const fin = isFinance(s.role);
  const [ref, people, accounts] = await Promise.all([getRefData(), fin ? getPeople() : Promise.resolve([]), fin ? getAccounts() : Promise.resolve([])]);
  return (
    <div>
      <PageHeader title={t("exp.add")} description={t("exp.subtitle")} />
      <ExpenseForm mode="create" isFinance={fin} userId={s.userId}
        refData={{ categories: ref.categories, currencies: ref.currencies, latestRates: ref.latestRates, people: people.filter((p) => p.is_active), accounts }} />
    </div>
  );
}
