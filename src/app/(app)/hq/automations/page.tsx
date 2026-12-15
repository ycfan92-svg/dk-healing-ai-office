import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { AI_TIER, AUTOMATION_CATEGORY, AUTOMATION_STATUS, FREQUENCY, isoAgo, lbl } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { Table, Td, Th } from "@/components/ui/table";
import { AgentChip, HqNotInstalled, hqPage, SubNav } from "../hq-ui";

export const metadata = { title: "Automation Centre" };

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { loc, T, ready, installed, flags } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const sp = await searchParams;
  const supabase = await createClient();
  const [autos, agents, runs] = await Promise.all([
    supabase.from("hq_automations").select("id, code, name_zh, name, category, agent_id, frequency, run_at, status, handler, requires, ai_tier, last_run_at, next_run_at, last_status, last_message, consecutive_failures").order("sort_order"),
    supabase.from("ai_agents").select("id, name, avatar, avatar_color"),
    supabase.from("hq_automation_runs").select("id, status").gte("started_at", isoAgo(86400_000)).limit(2000),
  ]);
  const agentById = new Map((agents.data ?? []).map((a) => [a.id, a]));
  const view = sp.view ?? "built";
  let list = autos.data ?? [];
  if (view === "built") list = list.filter((a) => a.handler);
  if (view === "library") list = list.filter((a) => !a.handler || a.requires.length > 0);
  if (sp.category) list = list.filter((a) => a.category === sp.category);
  const cats = [...new Set(list.map((a) => a.category))];
  const enabled = (autos.data ?? []).filter((a) => a.status === "enabled").length;
  const failing = (autos.data ?? []).filter((a) => a.status === "enabled" && a.consecutive_failures > 0).length;
  const ok24 = (runs.data ?? []).filter((r) => r.status === "success").length;
  const fail24 = (runs.data ?? []).filter((r) => r.status === "failed").length;

  return (
    <div className="space-y-6">
      <PageHeader title={T("自动化中心", "Automation centre")}
        description={T("已启用的规则由服务器定时器（Supabase pg_cron，每 15 分钟检查一次）执行，关掉网站也会继续运行。全部用 SQL 规则，不消耗 AI 费用。未完成或缺少接入的自动化只显示「未启用」。",
          "Enabled rules run on the server scheduler (Supabase pg_cron, checked every 15 minutes) even with the website closed. All are SQL rules with no AI cost. Templates not built yet or missing an integration show as Not enabled.")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label={T("已启用", "Enabled")} value={enabled} />
        <Stat label={T("模板库（未启用）", "Library (not enabled)")} value={(autos.data ?? []).length - enabled} />
        <Stat label={T("24 小时成功执行", "Successful runs 24h")} value={ok24} tone="positive" />
        <Stat label={T("24 小时失败", "Failed runs 24h")} value={fail24} tone={fail24 ? "negative" : undefined} />
        <Stat label={T("服务器定时器", "Server scheduler")} value={flags["hq.scheduler"] ? T("运行中", "On") : T("已关闭", "Off")} tone={flags["hq.scheduler"] ? "positive" : "warning"} sub={failing ? T(`${failing} 个自动化正在失败`, `${failing} failing`) : undefined} />
      </div>
      <SubNav active={`/hq/automations?view=${view}`} items={[
        { href: "/hq/automations?view=built", label: T("已建好的规则", "Built rules") },
        { href: "/hq/automations?view=library", label: T("自动化模板库", "Automation library") },
        { href: "/hq/automations?view=all", label: T("全部", "All") },
      ]} />
      {cats.map((c) => (
        <Card key={c}>
          <CardHeader title={lbl(loc, AUTOMATION_CATEGORY, c)} />
          <Table>
            <thead><tr><Th>{T("自动化", "Automation")}</Th><Th className="hidden md:table-cell">{T("负责员工", "Agent")}</Th><Th className="hidden md:table-cell">{T("频率", "Frequency")}</Th><Th className="hidden lg:table-cell">{T("上次执行", "Last run")}</Th><Th className="hidden lg:table-cell">{T("下次执行", "Next run")}</Th><Th>{T("状态", "Status")}</Th></tr></thead>
            <tbody>
              {list.filter((a) => a.category === c).map((a) => (
                <tr key={a.id} className="hover:bg-surface-2/50">
                  <Td><Link href={`/hq/automations/${a.id}`} className="font-medium hover:text-gold">{a.name_zh}</Link>
                    <span className="block text-[11px] text-muted">{lbl(loc, AI_TIER, a.ai_tier)}{a.requires.length ? ` · ${T("缺少：", "Needs: ")}${a.requires.join("、")}` : ""}{a.last_message && a.status === "enabled" ? ` · ${a.last_message}` : ""}</span></Td>
                  <Td className="hidden md:table-cell"><AgentChip a={a.agent_id ? agentById.get(a.agent_id) : null} href={false} /></Td>
                  <Td className="hidden md:table-cell text-muted">{lbl(loc, FREQUENCY, a.frequency)}{a.frequency === "daily" || a.frequency === "weekly" ? ` ${a.run_at.slice(0, 5)}` : ""}</Td>
                  <Td className="hidden lg:table-cell text-muted">{a.last_run_at ? formatDateTime(a.last_run_at) : "—"}</Td>
                  <Td className="hidden lg:table-cell text-muted">{a.status === "enabled" && a.next_run_at ? formatDateTime(a.next_run_at) : "—"}</Td>
                  <Td>{a.status === "enabled" && a.consecutive_failures > 0 ? <Badge tone="danger">{T(`失败 ${a.consecutive_failures} 次`, `Failed ×${a.consecutive_failures}`)}</Badge>
                    : <Badge tone={a.status === "enabled" ? "success" : a.status === "paused" ? "warning" : "neutral"}>{lbl(loc, AUTOMATION_STATUS, a.status)}</Badge>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ))}
    </div>
  );
}
