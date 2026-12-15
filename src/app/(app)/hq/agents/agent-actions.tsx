"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { tx, type Loc } from "@/lib/hq/labels";
import { addAgentMemory, createTask, saveAgent, setAgentActivation, setAgentTools } from "../actions";

type Opt = { value: string; label: string };
export type AgentEdit = {
  id: string; name: string; avatar: string; avatar_color: string; job_title: string; job_title_zh: string | null; department_id: string; reports_to: string | null;
  job_description: string | null; personality: string | null; work_shift: string; skills: string[]; kpis: string[]; escalation_rules: string | null; permission_level: number; monthly_ai_budget_usd: number;
};

export function AgentEditForm({ loc, a, departments, managers, shifts }: { loc: Loc; a: AgentEdit; departments: Opt[]; managers: Opt[]; shifts: Opt[] }) {
  const T = tx(loc);
  return (
    <ActionButton size="sm" variant="outline" confirm={{ title: T(`编辑 ${a.name}`, `Edit ${a.name}`), description: T("改名、换头像、调整职位、性格、职责及权限。", "Rename, change avatar, position, personality, duties and permissions.") }}
      extra={[
        { name: "name", label: T("名字", "Name"), required: true, defaultValue: a.name },
        { name: "avatar", label: T("头像（emoji 或 https 图片网址）", "Avatar (emoji or https image URL)"), required: true, defaultValue: a.avatar },
        { name: "avatar_color", label: T("代表色 #RRGGBB", "Colour #RRGGBB"), defaultValue: a.avatar_color },
        { name: "job_title", label: T("职位（英文）", "Job title"), required: true, defaultValue: a.job_title },
        { name: "job_title_zh", label: T("职位（中文）", "Job title (Chinese)"), defaultValue: a.job_title_zh ?? "" },
        { name: "department_id", label: T("部门", "Department"), type: "select", required: true, options: departments, defaultValue: a.department_id },
        { name: "reports_to", label: T("直属上司", "Reports to"), type: "select", options: managers.filter((m) => m.value !== a.id), defaultValue: a.reports_to ?? "" },
        { name: "job_description", label: T("工作职责", "Job description"), type: "textarea", defaultValue: a.job_description ?? "" },
        { name: "personality", label: T("性格", "Personality"), defaultValue: a.personality ?? "" },
        { name: "work_shift", label: T("班次", "Shift"), type: "select", required: true, options: shifts, defaultValue: a.work_shift },
        { name: "skills", label: T("技能（逗号分隔）", "Skills (comma separated)"), defaultValue: a.skills.join(", ") },
        { name: "kpis", label: T("绩效指标（逗号分隔）", "KPIs (comma separated)"), defaultValue: a.kpis.join(", ") },
        { name: "escalation_rules", label: T("升级规则", "Escalation rules"), type: "textarea", defaultValue: a.escalation_rules ?? "" },
        { name: "permission_level", label: T("权限等级（L4 永远需要 Founder 批准）", "Permission level (L4 always needs the Founder)"), type: "select", required: true, defaultValue: String(a.permission_level),
          options: [{ value: "1", label: T("L1 读取及分析", "L1 Read & analyze") }, { value: "2", label: T("L2 准备及整理", "L2 Prepare & organize") }, { value: "3", label: T("L3 已批准的例行执行", "L3 Approved routine execution") }] },
        { name: "monthly_ai_budget_usd", label: T("每月 AI 预算 (US$)", "Monthly AI budget (US$)"), type: "number", defaultValue: String(a.monthly_ai_budget_usd) },
      ]}
      action={(v) => saveAgent(a.id, v)}>
      {T("编辑员工", "Edit")}
    </ActionButton>
  );
}

export function ActivationButtons({ loc, id, activation }: { loc: Loc; id: string; activation: string }) {
  const T = tx(loc);
  if (activation === "active") return <ActionButton size="sm" variant="outline" confirm={{ title: T("暂停这位员工？", "Pause this employee?"), description: T("暂停后 TA 负责的自动化不会执行（会显示失败并提醒）。", "Their automations will not run while paused.") }} action={() => setAgentActivation(id, "paused")}>{T("暂停", "Pause")}</ActionButton>;
  return <ActionButton size="sm" variant="gold" action={() => setAgentActivation(id, "active")}>{activation === "paused" ? T("恢复", "Resume") : T("启用", "Activate")}</ActionButton>;
}

export function AssignTaskButton({ loc, agentId, divisions }: { loc: Loc; agentId: string; divisions: Opt[] }) {
  const T = tx(loc);
  return (
    <ActionButton size="sm" variant="default" confirm={{ title: T("分配任务", "Assign task") }}
      extra={[
        { name: "title", label: T("任务", "Task"), required: true },
        { name: "objective", label: T("目标 / 说明", "Objective"), type: "textarea" },
        { name: "division_id", label: T("品牌", "Division"), type: "select", options: divisions },
        { name: "priority", label: T("优先级", "Priority"), type: "select", defaultValue: "normal", options: [{ value: "low", label: T("低", "Low") }, { value: "normal", label: T("普通", "Normal") }, { value: "high", label: T("高", "High") }, { value: "urgent", label: T("紧急", "Urgent") }] },
        { name: "due_date", label: T("期限", "Deadline"), type: "date" },
      ]}
      action={(v) => createTask({ ...v, assignee_agent_id: agentId })}>
      {T("分配任务", "Assign task")}
    </ActionButton>
  );
}

export function MemoryForm({ loc, agentId }: { loc: Loc; agentId: string }) {
  const T = tx(loc);
  return (
    <ActionButton size="sm" variant="outline" confirm={{ title: T("新增工作记忆", "Add working memory"), description: T("只保存经过筛选的业务事实或已批准决策。短期记忆 7 天后自动删除。", "Only curated business facts or approved decisions. Short-term memory expires after 7 days.") }}
      extra={[
        { name: "kind", label: T("类型", "Type"), type: "select", required: true, defaultValue: "long_term", options: [{ value: "long_term", label: T("长期营运记忆", "Long-term") }, { value: "short_term", label: T("短期记忆（7 天）", "Short-term (7 days)") }] },
        { name: "content", label: T("内容", "Content"), type: "textarea", required: true },
        { name: "source", label: T("来源", "Source"), defaultValue: "Founder" },
      ]}
      action={(v) => addAgentMemory(agentId, v)}>
      {T("新增记忆", "Add memory")}
    </ActionButton>
  );
}

export function ToolsEditor({ loc, agentId, all, selected, canEdit }: { loc: Loc; agentId: string; all: { key: string; name_zh: string | null; name: string; level: number; status: string }[]; selected: string[]; canEdit: boolean }) {
  const T = tx(loc);
  const router = useRouter();
  const [sel, setSel] = useState(selected);
  const [pending, start] = useTransition();
  const dirty = sel.slice().sort().join() !== selected.slice().sort().join();
  return (
    <div className="space-y-2">
      <div className="grid gap-1.5 sm:grid-cols-2">
        {all.map((t) => (
          <label key={t.key} className="flex items-center gap-2 text-xs">
            <input type="checkbox" disabled={!canEdit} checked={sel.includes(t.key)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, t.key] : s.filter((x) => x !== t.key)))} />
            <span className={t.status !== "available" ? "text-muted" : ""}>{loc === "zh" ? t.name_zh ?? t.name : t.name}</span>
            <span className="text-[10px] text-muted">L{t.level}{t.status === "not_connected" ? T(" · 未接入", " · not connected") : t.status === "planned" ? T(" · 规划中", " · planned") : ""}</span>
          </label>
        ))}
      </div>
      {canEdit && dirty && <Button size="sm" disabled={pending} onClick={() => start(async () => { const r = await setAgentTools(agentId, sel); if (!r.ok) toast.error(r.error); else { toast.success("✓"); router.refresh(); } })}>{T("保存工具权限", "Save tools")}</Button>}
    </div>
  );
}
