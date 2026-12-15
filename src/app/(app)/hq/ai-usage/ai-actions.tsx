"use client";
import { ActionButton } from "@/components/action-button";
import { tx, type Loc } from "@/lib/hq/labels";
import { saveAiSettings, setAiKillSwitch, setFeatureFlag } from "../actions";

type Settings = {
  daily_budget_usd: number; monthly_budget_usd: number; emergency_reserve_usd: number;
  tier1_model: string; tier2_model: string; tier3_model: string;
  max_tokens_per_task: number; max_agent_turns: number;
  briefing_time: string; quiet_hours_start: string; quiet_hours_end: string;
};

export function AiSettingsForm({ loc, s }: { loc: Loc; s: Settings }) {
  const T = tx(loc);
  const t5 = (v: string) => v.slice(0, 5);
  return (
    <ActionButton size="sm" variant="outline" confirm={{ title: T("AI 预算与设置", "AI budget & settings"), description: T("预算用完后，AI 调用会自动停止，规则自动化（不用 AI）照常运行。", "When the budget runs out, AI calls stop automatically; rule automations (no AI) keep running.") }}
      extra={[
        { name: "daily_budget_usd", label: T("每日预算 (USD)", "Daily budget (USD)"), type: "number", required: true, defaultValue: String(s.daily_budget_usd) },
        { name: "monthly_budget_usd", label: T("每月预算 (USD)", "Monthly budget (USD)"), type: "number", required: true, defaultValue: String(s.monthly_budget_usd) },
        { name: "emergency_reserve_usd", label: T("紧急预留 (USD)", "Emergency reserve (USD)"), type: "number", required: true, defaultValue: String(s.emergency_reserve_usd) },
        { name: "tier1_model", label: T("Tier 1 模型（轻量）", "Tier 1 model (light)"), required: true, defaultValue: s.tier1_model },
        { name: "tier2_model", label: T("Tier 2 模型（标准）", "Tier 2 model (standard)"), required: true, defaultValue: s.tier2_model },
        { name: "tier3_model", label: T("Tier 3 模型（高级，需批准）", "Tier 3 model (advanced, approval)"), required: true, defaultValue: s.tier3_model },
        { name: "max_tokens_per_task", label: T("每个任务最多 Token", "Max tokens per task"), type: "number", required: true, defaultValue: String(s.max_tokens_per_task) },
        { name: "max_agent_turns", label: T("每个任务最多 AI 回合", "Max AI turns per task"), type: "number", required: true, defaultValue: String(s.max_agent_turns) },
        { name: "briefing_time", label: T("每日简报时间", "Daily briefing time"), type: "time", required: true, defaultValue: t5(s.briefing_time) },
        { name: "quiet_hours_start", label: T("免打扰开始", "Quiet hours start"), type: "time", required: true, defaultValue: t5(s.quiet_hours_start) },
        { name: "quiet_hours_end", label: T("免打扰结束", "Quiet hours end"), type: "time", required: true, defaultValue: t5(s.quiet_hours_end) },
      ]}
      action={(v) => saveAiSettings(v)}>
      {T("修改设置", "Edit settings")}
    </ActionButton>
  );
}

export function KillSwitch({ loc, enabled, providerConnected }: { loc: Loc; enabled: boolean; providerConnected: boolean }) {
  const T = tx(loc);
  if (enabled) return <ActionButton size="sm" variant="outline" confirm={{ title: T("立即关闭所有 AI 调用？", "Stop all AI calls now?") }} action={() => setAiKillSwitch(false)}>{T("关闭 AI（紧急停止）", "Turn AI off (kill switch)")}</ActionButton>;
  if (!providerConnected) return null;
  return <ActionButton size="sm" variant="gold" confirm={{ title: T("开启 AI 调用？", "Turn on AI calls?"), description: T("开启后会按预算产生 AI 费用。", "This will incur AI costs within your budget.") }} action={() => setAiKillSwitch(true)}>{T("开启 AI", "Turn AI on")}</ActionButton>;
}

export function FlagToggle({ loc, flagKey, enabled }: { loc: Loc; flagKey: string; enabled: boolean }) {
  const T = tx(loc);
  return enabled
    ? <ActionButton size="sm" variant="outline" confirm={{ title: T("关闭这个功能？", "Turn this off?") }} action={() => setFeatureFlag(flagKey, false)}>{T("关闭", "Turn off")}</ActionButton>
    : <ActionButton size="sm" variant="gold" action={() => setFeatureFlag(flagKey, true)}>{T("开启", "Turn on")}</ActionButton>;
}
