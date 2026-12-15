import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { HqNotInstalled, hqPage } from "../hq-ui";
import { FlagToggle } from "../ai-usage/ai-actions";
import { loadOfficeSnapshot } from "./snapshot";
import { OfficeClient } from "./office-client";

export const metadata = { title: "Virtual Office" };

export default async function OfficePage() {
  const { s, loc, T, ready, installed, flags } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const isOwner = s.role === "owner";
  if (!flags["hq.virtual_office"]) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <PageHeader title={T("虚拟办公室", "Virtual office")} />
        <Card><CardBody className="space-y-3 text-sm">
          <p>{T("2.5D 虚拟总部已经准备好：4 层楼、33 位员工、Founder 角色。员工的工作状态来自真实任务，动画在浏览器本地运行，不消耗 AI 费用。",
            "The 2.5D headquarters is ready: 4 floors, 33 employees and your Founder character. Work states come from real tasks; animation runs locally in the browser with no AI cost.")}</p>
          {isOwner ? <FlagToggle loc={loc} flagKey="hq.virtual_office" enabled={false} /> : <p className="text-muted">{T("请 Founder 开启这个功能。", "Ask the Founder to turn this on.")}</p>}
        </CardBody></Card>
      </div>
    );
  }
  const snap = await loadOfficeSnapshot();
  return (
    <div className="space-y-3">
      <PageHeader title={T("虚拟办公室", "Virtual office")} description={T("DK AI Headquarters · 你的 AI 员工正在这里工作", "DK AI Headquarters · where your AI staff work")} />
      <OfficeClient loc={loc} initial={snap} isOwner={isOwner} />
    </div>
  );
}
