import { agentState } from "@/lib/hq/labels";

/**
 * Two separate states (spec §16):
 *  - actual:   from real task / automation records (never invented)
 *  - presence: whether the character is drawn in the office (shift / activation)
 * Idle wandering and coffee breaks are visual only and only ever happen when actual = standby.
 */
export type OfficeAgent = {
  id: string; code: string; name: string; avatar: string; color: string;
  title: string; title_zh: string | null; department: string | null;
  activation: string; is_npc: boolean; work_shift: string;
  counts: Record<string, number>;
  current: { id: string; ref_no: string | null; title: string; status: string } | null;
  doneToday: number;
  aiCostMonth: number;
};

export type Presence = "present" | "off_shift" | "empty_desk";

export function onShift(shift: string, klHour: number) {
  if (shift === "all_day") return true;
  if (shift === "morning") return klHour >= 8 && klHour < 16;
  if (shift === "evening") return klHour >= 16;
  if (shift === "night") return klHour < 8;
  return false;
}

export function officeState(a: Pick<OfficeAgent, "activation" | "is_npc" | "work_shift" | "counts">, klHour: number) {
  const actual = agentState(a, a.counts);
  let presence: Presence;
  if (actual === "paused" || actual === "not_enabled") presence = "empty_desk";
  // Real work always shows, whatever the visual shift.
  else if (actual !== "standby" && actual !== "npc") presence = "present";
  else presence = onShift(a.work_shift, klHour) ? "present" : "off_shift";
  return { actual, presence };
}

/** Malaysia hour (0–23) for a given instant. */
export function klHour(d = new Date()) {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kuala_Lumpur" }).format(d));
}

/** Bubble icon above a character: real state first. */
export function stateIcon(actual: string) {
  switch (actual) {
    case "working": return "💻";
    case "in_meeting": return "🗣️";
    case "reviewing": return "📄";
    case "waiting_approval": return "⏳";
    case "waiting_data": return "❔";
    case "error": return "⚠️";
    default: return "";
  }
}

/** What the "working" pose looks like for a department (purely cosmetic). */
export function workProp(department: string | null) {
  switch (department) {
    case "finance": return "🧮";
    case "sales_growth": case "customer_experience": return "📞";
    case "creative_studio": return "✏️";
    case "technology": return "⌨️";
    case "administration": return "🗂️";
    case "quality_risk": return "🔍";
    case "supply_chain": return "📦";
    default: return "💻";
  }
}
