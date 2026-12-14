import { requireCapability } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { ComingSoon } from "@/components/coming-soon";

export default async function Page() {
  await requireCapability("dashboard.view");
  const { t } = await getT();
  return <ComingSoon title={t("nav.assistant")} phase={2} phaseLabel={t("common.coming_phase", { phase: "Phase 2" })} points={[ t("p2.assistant.1"), t("p2.assistant.2"), t("p2.assistant.3"),]} />;
}
