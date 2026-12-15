import { ComingSoon } from "@/components/coming-soon";
import { hqPage, HqNotInstalled } from "../hq-ui";

export const metadata = { title: "Virtual Office" };

export default async function OfficePage() {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  return (
    <ComingSoon title={T("虚拟办公室", "Virtual office")} phase={2} phaseLabel={T("Phase 2 · 未启用", "Phase 2 · not enabled")} points={[
      T("2.5D 等距视角的 DK AI 总部：CEO 办公室、四个品牌区域、九个共享部门及会议室。", "2.5D isometric DK AI HQ: CEO office, four brand zones, nine shared departments and meeting rooms."),
      T("员工动作只来自真实任务状态（工作中、开会、等待审批、受阻），不会为了好看而假装忙碌。", "Staff animation only reflects real task states (working, meeting, waiting approval, blocked); no fake busyness."),
      T("动画在浏览器本地运行，不消耗 AI 费用。", "Animations run locally in the browser with no AI cost."),
      T("目前请使用 AI 员工和任务中心查看每位员工的真实状态。", "For now, see each agent's real status under AI staff and the task centre."),
    ]} />
  );
}
