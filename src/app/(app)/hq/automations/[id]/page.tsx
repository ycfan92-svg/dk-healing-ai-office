import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils";
import { AI_TIER, AUTOMATION_CATEGORY, AUTOMATION_STATUS, FREQUENCY, lbl, LEVEL, RUN_STATUS } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/components/ui/table";
import { AgentChip, HqNotInstalled, hqPage } from "../../hq-ui";
import { RunButtons, ToggleAutomation } from "../automation-actions";

export default async function AutomationPage({ params }: { params: Promise<{ id: string }> }) {
  const { s, loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const { id } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase.from("hq_automations").select("*").eq("id", id).maybeSingle();
  if (!a) notFound();
  const [agent, division, runs, openTasks] = await Promise.all([
    a.agent_id ? supabase.from("ai_agents").select("id, name, avatar, avatar_color").eq("id", a.agent_id).single() : Promise.resolve({ data: null }),
    a.division_id ? supabase.from("business_divisions").select("name").eq("id", a.division_id).single() : Promise.resolve({ data: null }),
    supabase.from("hq_automation_runs").select("*").eq("automation_id", id).order("started_at", { ascending: false }).limit(30),
    supabase.from("hq_tasks").select("id", { count: "exact", head: true }).eq("automation_id", id).not("status", "in", "(completed,cancelled,failed)"),
  ]);
  const built = !!a.handler && a.requires.length === 0;
  const isOwner = can(s.role, "hq.manage");

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title={<span className="flex flex-wrap items-center gap-2">{a.name_zh}<Badge tone={a.status === "enabled" ? "success" : a.status === "paused" ? "warning" : "neutral"}>{lbl(loc, AUTOMATION_STATUS, a.status)}</Badge></span>}
        description={<span className="font-mono text-xs">{a.code}</span>}
        actions={isOwner ? <ToggleAutomation loc={loc} id={a.id} status={a.status} canEnable={built} /> : undefined} />
      {!built && <p className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">{a.handler ? T("缺少接入：", "Missing integration: ") + a.requires.join("、") : T("这个自动化模板尚未开发（需要的接入：", "This template is not built yet (needs: ") + (a.requires.join("、") || "—") + T("）。系统不会假装它在运行。", "). It is never shown as running.")}</p>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={T("设定", "Configuration")} />
          <CardBody className="grid gap-4 text-sm sm:grid-cols-2">
            <Info k={T("说明", "Description")} v={a.description_zh} wide />
            <Info k={T("类别", "Category")} v={lbl(loc, AUTOMATION_CATEGORY, a.category)} />
            <Info k={T("品牌", "Division")} v={division.data?.name ?? T("集团", "Group")} />
            <Info k={T("触发方式", "Trigger")} v={`${a.trigger_type === "schedule" ? T("定时", "Scheduled") : a.trigger_type === "event" ? T("事件", "Event") : T("手动", "Manual")} · ${lbl(loc, FREQUENCY, a.frequency)}${a.frequency === "daily" || a.frequency === "weekly" || a.frequency === "monthly" ? ` ${a.run_at.slice(0, 5)}（MYT）` : ""}`} />
            <Info k={T("条件", "Conditions")} v={a.conditions_zh} />
            <Info k={T("动作", "Actions")} v={a.actions_zh} />
            <Info k={T("所需权限", "Required permission")} v={lbl(loc, LEVEL, a.required_level)} />
            <Info k={T("AI 等级 / 最高 AI 成本", "AI tier / max AI cost")} v={`${lbl(loc, AI_TIER, a.ai_tier)} · US$ ${Number(a.max_ai_cost_usd).toFixed(2)}`} />
            <Info k={T("重试规则", "Retry rule")} v={T(`失败后自动重试 ${a.retry_max} 次（10、20、40 分钟…），仍失败则升级给 BYTE 及 Founder`, `Retries ${a.retry_max}× with backoff (10, 20, 40 min…), then escalates to BYTE and the Founder`)} />
            <Info k={T("上次执行", "Last run")} v={a.last_run_at ? `${formatDateTime(a.last_run_at)} · ${a.last_status === "success" ? T("成功", "Success") : T("失败", "Failed")}` : "—"} />
            <Info k={T("下次执行", "Next run")} v={a.status === "enabled" && a.next_run_at ? formatDateTime(a.next_run_at) : "—"} />
            <Info k={T("执行结果", "Result")} v={a.last_message} />
            {a.last_error && <Info k={T("错误", "Error")} v={a.last_error} wide />}
            <Info k={T("由它建立且未完成的任务", "Open tasks it created")} v={String(openTasks.count ?? 0)} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={T("负责员工", "Responsible agent")} />
          <CardBody className="space-y-4">
            <AgentChip a={agent.data} />
            {a.handler ? <RunButtons loc={loc} code={a.code} enabled={a.status === "enabled"} /> : null}
            <p className="text-xs text-muted">{T("测试运行只显示会产生的结果，不会建立任务、发送信息或修改任何资料。", "A dry run only shows what would happen: no tasks, messages or data changes.")}</p>
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader title={T("执行记录", "Execution log")} />
        <Table>
          <thead><tr><Th>{T("时间", "Time")}</Th><Th>{T("方式", "Trigger")}</Th><Th>{T("结果", "Result")}</Th><Th>{T("说明", "Message")}</Th></tr></thead>
          <tbody>
            {(runs.data ?? []).length === 0 && <EmptyRow colSpan={4}>{T("还没有执行记录", "No runs yet")}</EmptyRow>}
            {(runs.data ?? []).map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap text-muted">{formatDateTime(r.started_at)}</Td>
                <Td className="text-muted">{r.trigger === "schedule" ? T("定时器", "Scheduler") : r.trigger === "test" ? T("测试", "Test") : T("手动", "Manual")}</Td>
                <Td><Badge tone={r.status === "success" ? "success" : r.status === "failed" ? "danger" : "neutral"}>{lbl(loc, RUN_STATUS, r.status)}</Badge></Td>
                <Td className="text-xs">{r.message}{r.error && <span className="block text-danger">{r.error}</span>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

function Info({ k, v, wide }: { k: string; v: string | null | undefined; wide?: boolean }) {
  return <div className={wide ? "sm:col-span-2" : ""}><p className="text-xs text-muted">{k}</p><p className="mt-0.5 whitespace-pre-line">{v || "—"}</p></div>;
}
