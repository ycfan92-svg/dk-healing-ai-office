import { requireCapability } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { ComingSoon } from "@/components/coming-soon";

export default async function Page() {
  await requireCapability("settings.manage");
  const { t } = await getT();
  return <ComingSoon title={t("nav.integrations")} phase={3} phaseLabel={t("common.coming_phase", { phase: "Phase 3" })} points={[ t("p3.integrations.1"), t("p3.integrations.2"), t("p3.integrations.3"),]} />;
}
