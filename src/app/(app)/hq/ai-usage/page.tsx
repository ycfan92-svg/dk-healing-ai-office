import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { aiProviderConfigured, emailConfigured } from "@/lib/hq/server";
import { isoAgo } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { Table, Td, Th } from "@/components/ui/table";
import { HqNotInstalled, hqPage } from "../hq-ui";
import { AiSettingsForm, FlagToggle, KillSwitch } from "./ai-actions";

export const metadata = { title: "AI Cost" };

const usd = (n: number) => `$${n.toFixed(n > 0 && n < 0.01 ? 4 : 2)}`;
const TOGGLEABLE = new Set(["hq", "hq.scheduler", "hq.virtual_office"]);

export default async function AiUsagePage() {
  const { s, loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const isOwner = s.role === "owner";
  const supabase = await createClient();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const dayStart = isoAgo(86400_000);
  const [settings, usage, agents, integrations, flags] = await Promise.all([
    supabase.from("hq_ai_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("hq_ai_usage_logs").select("agent_id, model, tier, input_tokens, output_tokens, cost_usd, status, created_at").gte("created_at", monthStart).order("created_at", { ascending: false }).limit(5000),
    supabase.from("ai_agents").select("id, name"),
    supabase.from("hq_integrations").select("*").order("sort_order"),
    supabase.from("feature_flags").select("key, enabled, label, label_zh, description_zh").order("key"),
  ]);
  const st = settings.data;
  const providerConnected = aiProviderConfigured();
  const logs = usage.data ?? [];
  const month = logs.reduce((a, l) => a + Number(l.cost_usd), 0);
  const today = logs.filter((l) => l.created_at >= dayStart).reduce((a, l) => a + Number(l.cost_usd), 0);
  const blocked = logs.filter((l) => l.status.startsWith("blocked")).length;
  const agentName = new Map((agents.data ?? []).map((a) => [a.id, a.name]));
  const byAgent = new Map<string, { calls: number; cost: number; tokens: number }>();
  for (const l of logs) {
    const k = l.agent_id ?? "—";
    const e = byAgent.get(k) ?? { calls: 0, cost: 0, tokens: 0 };
    e.calls++; e.cost += Number(l.cost_usd); e.tokens += l.input_tokens + l.output_tokens;
    byAgent.set(k, e);
  }
  const intStatus = (key: string, status: string) => key === "anthropic" ? (providerConnected ? "connected" : "not_connected") : key === "email" ? (emailConfigured() ? "connected" : "not_connected") : status;

  return (
    <div className="space-y-6">
      <PageHeader title={T("AI 成本管理", "AI cost management")}
        description={T("33 位 AI 员工不等于 33 份 AI 费用。现在所有自动化都是 Tier 0（SQL 规则），费用为 0。只有接入 AI 供应商、Founder 开启 AI 并设定预算后，才会产生费用。",
          "33 AI staff does not mean 33 AI bills. All automations are currently Tier 0 (SQL rules) and cost nothing. Costs only start after an AI provider is connected and the Founder turns AI on with a budget.")}
        actions={isOwner && st ? <AiSettingsForm loc={loc} s={st} /> : undefined} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={T("AI 供应商", "AI provider")} value={providerConnected ? T("已接入", "Connected") : "Not Connected"} tone={providerConnected ? "positive" : "warning"} />
        <Stat label={T("AI 总开关", "AI kill switch")} value={st?.ai_enabled ? T("开启", "On") : T("关闭", "Off")} tone={st?.ai_enabled ? "positive" : undefined} sub={T("关闭 = 不会调用任何付费模型", "Off = no paid model calls")} />
        <Stat label={T("过去 24 小时", "Last 24h")} value={usd(today)} sub={st ? `${T("每日上限", "Daily cap")} ${usd(Number(st.daily_budget_usd))}` : undefined} />
        <Stat label={T("本月", "This month")} value={usd(month)} sub={st ? `${T("每月上限", "Monthly cap")} ${usd(Number(st.monthly_budget_usd))}${blocked ? ` · ${T("被预算拦截", "blocked")} ${blocked}` : ""}` : undefined} />
      </div>

      {isOwner && (
        <Card>
          <CardHeader title={T("AI 总开关", "AI kill switch")} />
          <CardBody className="space-y-2 text-sm">
            {providerConnected
              ? <p className="text-muted">{T("AI 供应商已接入。开启后，AI 员工可以在预算内调用模型；随时可以一键关闭。", "The AI provider is connected. When on, AI staff may call models within budget; turn it off any time.")}</p>
              : <p className="text-muted">{T("AI 供应商尚未接入（Not Connected），所以不能开启。需要在 Netlify 环境变量加入 ANTHROPIC_API_KEY（会产生费用），目前保持免费模式。", "The AI provider is Not Connected, so AI cannot be turned on. It needs ANTHROPIC_API_KEY in Netlify (paid). Staying in free mode for now.")}</p>}
            <KillSwitch loc={loc} enabled={!!st?.ai_enabled} providerConnected={providerConnected} />
          </CardBody>
        </Card>
      )}

      {st && (
        <Card>
          <CardHeader title={T("模型路由（接入 AI 后生效）", "Model router (applies once AI is connected)")} />
          <Table>
            <thead><tr><Th>{T("等级", "Tier")}</Th><Th>{T("用途", "Use")}</Th><Th>{T("模型", "Model")}</Th></tr></thead>
            <tbody>
              <tr><Td>Tier 0</Td><Td className="text-muted">{T("规则、计算、提醒、重复检查（现在全部自动化）", "Rules, calculations, reminders, duplicate checks (all current automations)")}</Td><Td>{T("不用 AI · 免费", "No AI · free")}</Td></tr>
              <tr><Td>Tier 1</Td><Td className="text-muted">{T("分类、摘要、简单回复", "Classification, summaries, simple replies")}</Td><Td className="font-mono text-xs">{st.tier1_model}</Td></tr>
              <tr><Td>Tier 2</Td><Td className="text-muted">{T("文案、分析、报告", "Copywriting, analysis, reports")}</Td><Td className="font-mono text-xs">{st.tier2_model}</Td></tr>
              <tr><Td>Tier 3</Td><Td className="text-muted">{T("策略、复杂决策（需 Founder 批准）", "Strategy, complex decisions (Founder approval)")}</Td><Td className="font-mono text-xs">{st.tier3_model}</Td></tr>
            </tbody>
          </Table>
          <CardBody className="text-xs text-muted">
            {T(`每个任务最多 ${st.max_tokens_per_task} Token、${st.max_agent_turns} 个 AI 回合 · 每日简报 ${st.briefing_time.slice(0, 5)} · 免打扰 ${st.quiet_hours_start.slice(0, 5)}–${st.quiet_hours_end.slice(0, 5)}（马来西亚时间）`,
              `Max ${st.max_tokens_per_task} tokens and ${st.max_agent_turns} AI turns per task · daily briefing ${st.briefing_time.slice(0, 5)} · quiet hours ${st.quiet_hours_start.slice(0, 5)}–${st.quiet_hours_end.slice(0, 5)} (Malaysia time)`)}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title={T("本月 AI 使用（按员工）", "AI usage this month (by agent)")} />
        {byAgent.size === 0 ? <CardBody className="text-sm text-muted">{T("本月没有任何 AI 调用，费用 $0.00。", "No AI calls this month. Cost $0.00.")}</CardBody> : (
          <Table>
            <thead><tr><Th>{T("员工", "Agent")}</Th><Th className="text-right">{T("调用", "Calls")}</Th><Th className="text-right">Token</Th><Th className="text-right">{T("费用", "Cost")}</Th></tr></thead>
            <tbody>
              {[...byAgent.entries()].sort((a, b) => b[1].cost - a[1].cost).map(([k, v]) => (
                <tr key={k}><Td>{agentName.get(k) ?? "—"}</Td><Td className="text-right tabular">{v.calls}</Td><Td className="text-right tabular">{v.tokens.toLocaleString()}</Td><Td className="text-right tabular">{usd(v.cost)}</Td></tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title={T("系统接入状态", "Integrations")} />
        <Table>
          <thead><tr><Th>{T("服务", "Service")}</Th><Th className="hidden md:table-cell">{T("数据范围", "Data scope")}</Th><Th className="hidden lg:table-cell">{T("上次同步", "Last sync")}</Th><Th>{T("状态", "Status")}</Th></tr></thead>
          <tbody>
            {(integrations.data ?? []).map((i) => {
              const status = intStatus(i.key, i.status);
              return (
                <tr key={i.key}>
                  <Td><span className="font-medium">{loc === "zh" ? i.name_zh ?? i.name : i.name}</span>{i.last_error && <span className="block text-[11px] text-danger">{i.last_error}</span>}</Td>
                  <Td className="hidden md:table-cell text-muted">{i.data_scope ?? "—"}</Td>
                  <Td className="hidden lg:table-cell text-muted">{i.last_sync_at ? formatDateTime(i.last_sync_at) : "—"}</Td>
                  <Td><Badge tone={status === "connected" ? "success" : status === "error" ? "danger" : "neutral"}>{status === "connected" ? T("已接入", "Connected") : status === "error" ? T("错误", "Error") : "Not Connected"}</Badge></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardHeader title={T("功能开关", "Feature flags")} />
        <Table>
          <thead><tr><Th>{T("功能", "Feature")}</Th><Th>{T("状态", "Status")}</Th>{isOwner && <Th />}</tr></thead>
          <tbody>
            {(flags.data ?? []).map((f) => (
              <tr key={f.key}>
                <Td><span className="font-medium">{loc === "zh" ? f.label_zh ?? f.label : f.label}</span><span className="block text-[11px] text-muted">{f.description_zh}</span></Td>
                <Td>{TOGGLEABLE.has(f.key) || f.key === "hq.ai_runtime"
                  ? <Badge tone={f.enabled ? "success" : "neutral"}>{f.enabled ? T("开启", "On") : T("关闭", "Off")}</Badge>
                  : <Badge tone="neutral">{T("未完成 · 未启用", "Not built · not enabled")}</Badge>}</Td>
                {isOwner && <Td className="text-right">{TOGGLEABLE.has(f.key) && <FlagToggle loc={loc} flagKey={f.key} enabled={f.enabled} />}</Td>}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
