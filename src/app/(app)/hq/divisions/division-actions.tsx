"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Select } from "@/components/ui/input";
import { tx, type Loc } from "@/lib/hq/labels";
import { saveDivision, setDivisionStatus, setUnitDivision } from "../actions";

type Opt = { value: string; label: string };
type D = { id?: string; name?: string; name_zh?: string | null; tagline_zh?: string | null; revenue_streams?: string[]; guardrails_zh?: string | null; monthly_target_myr?: number; monthly_ai_budget_usd?: number; color?: string; manager_agent_id?: string | null };

export function DivisionForm({ loc, d, managers, label }: { loc: Loc; d?: D; managers: Opt[]; label: string }) {
  const T = tx(loc);
  return (
    <ActionButton size="sm" variant={d?.id ? "outline" : "default"} confirm={{ title: label }} redirectTo={d?.id ? undefined : "/hq/divisions"}
      extra={[
        { name: "name", label: T("品牌名称（英文）", "Name"), required: true, defaultValue: d?.name ?? "" },
        { name: "name_zh", label: T("中文名称", "Chinese name"), defaultValue: d?.name_zh ?? "" },
        ...(d?.id ? [] : [{ name: "code", label: T("代码（小写英文，例如 dan_wellness）", "Code (e.g. dan_wellness)"), required: true }]),
        { name: "tagline_zh", label: T("业务定位", "Positioning"), type: "textarea" as const, defaultValue: d?.tagline_zh ?? "" },
        { name: "revenue_streams", label: T("收入来源（用逗号分隔）", "Revenue streams (comma separated)"), type: "textarea" as const, defaultValue: (d?.revenue_streams ?? []).join(", ") },
        { name: "monthly_target_myr", label: T("月度销售目标 (RM)", "Monthly sales target (RM)"), type: "number" as const, defaultValue: String(d?.monthly_target_myr ?? 0) },
        { name: "manager_agent_id", label: T("AI 品牌经理", "AI business manager"), type: "select" as const, options: managers, defaultValue: d?.manager_agent_id ?? "" },
        { name: "guardrails_zh", label: T("AI 守则 / 禁止事项", "AI guardrails"), type: "textarea" as const, defaultValue: d?.guardrails_zh ?? "" },
        { name: "monthly_ai_budget_usd", label: T("每月 AI 预算 (US$)", "Monthly AI budget (US$)"), type: "number" as const, defaultValue: String(d?.monthly_ai_budget_usd ?? 0) },
        { name: "color", label: T("颜色（#RRGGBB）", "Colour (#RRGGBB)"), defaultValue: d?.color ?? "#b8955a" },
      ]}
      action={(v) => saveDivision(d?.id ?? null, v)}>
      {label}
    </ActionButton>
  );
}

export function DivisionStatusButtons({ loc, id, status }: { loc: Loc; id: string; status: string }) {
  const T = tx(loc);
  return (
    <>
      {status !== "active" && <ActionButton size="sm" variant="outline" action={() => setDivisionStatus(id, "active")}>{T("恢复运营", "Reactivate")}</ActionButton>}
      {status === "active" && <ActionButton size="sm" variant="outline" confirm={{ title: T("暂停这个品牌？", "Pause this division?"), description: T("暂停后自动化业绩检查会停止，资料全部保留。", "Performance checks stop; all data is kept.") }} action={() => setDivisionStatus(id, "paused")}>{T("暂停", "Pause")}</ActionButton>}
      {status !== "archived" && <ActionButton size="sm" variant="ghost" confirm={{ title: T("归档这个品牌？", "Archive this division?"), description: T("归档后不再显示在指挥中心，资料保留，可以恢复。", "Hidden from the command centre; data kept; can be restored.") }} action={() => setDivisionStatus(id, "archived")}>{T("归档", "Archive")}</ActionButton>}
    </>
  );
}

/** Map an existing revenue category to a division (drives division revenue). */
export function UnitDivisionSelect({ unitId, value, options }: { unitId: string; value: string | null; options: Opt[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Select value={value ?? ""} disabled={pending} className="h-8 w-48 text-xs" onChange={(e) => {
      const v = e.target.value;
      start(async () => {
        const r = await setUnitDivision(unitId, v || null);
        if (!r.ok) toast.error(r.error); else { toast.success("✓"); router.refresh(); }
      });
    }}>
      <option value="">—</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </Select>
  );
}
