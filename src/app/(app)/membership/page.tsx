import { requireCapability } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { ComingSoon } from "@/components/coming-soon";

export default async function Page() {
  await requireCapability("customers.view");
  const { t } = await getT();
  return <ComingSoon title={t("nav.membership")} phase={3} phaseLabel={t("common.coming_phase", { phase: "Phase 3" })} points={[ t("p3.membership.1"), t("p3.membership.2"),]} />;
}
