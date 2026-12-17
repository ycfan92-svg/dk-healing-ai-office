import type { Tone } from "@/components/ui/badge";

export type Loc = "en" | "zh";
type Pair = [zh: string, en: string];
const pick = (loc: Loc, p: Pair | undefined, fallback: string) => (p ? (loc === "zh" ? p[0] : p[1]) : fallback);

export const TASK_STATUS: Record<string, Pair> = {
  new: ["新建", "New"], assigned: ["已分派", "Assigned"], in_progress: ["进行中", "In progress"], waiting_data: ["等待资料", "Waiting for data"],
  under_review: ["审核中", "Under review"], waiting_approval: ["等待批准", "Waiting for approval"], completed: ["已完成", "Completed"],
  blocked: ["受阻", "Blocked"], failed: ["失败", "Failed"], cancelled: ["已取消", "Cancelled"],
};
export const OPEN_STATUSES = ["new", "assigned", "in_progress", "waiting_data", "under_review", "waiting_approval", "blocked"] as const;
export const CLOSED_STATUSES = ["completed", "cancelled", "failed"] as const;
export const TASK_STATUS_FLOW = ["assigned", "in_progress", "waiting_data", "under_review", "completed", "blocked", "failed", "cancelled"] as const;

export function taskTone(s: string): Tone {
  switch (s) {
    case "completed": return "success";
    case "in_progress": case "under_review": return "info";
    case "waiting_approval": case "waiting_data": return "warning";
    case "blocked": case "failed": return "danger";
    case "new": case "assigned": return "gold";
    default: return "neutral";
  }
}

export const PRIORITY: Record<string, Pair> = { low: ["低", "Low"], normal: ["普通", "Normal"], high: ["高", "High"], urgent: ["紧急", "Urgent"] };
export const priorityTone = (p: string): Tone => (p === "urgent" ? "danger" : p === "high" ? "warning" : p === "low" ? "neutral" : "info");

export const SOURCE: Record<string, Pair> = {
  manual: ["手动", "Manual"], nova: ["NOVA 指令", "NOVA command"], automation: ["自动化", "Automation"], meeting: ["会议", "Meeting"], whatsapp: ["WhatsApp", "WhatsApp"], agent: ["AI 员工", "Agent"],
};

export const ACTIVATION: Record<string, Pair> = { active: ["已启用", "Active"], registered: ["已注册（待工具）", "Registered"], paused: ["已暂停", "Paused"], archived: ["已归档", "Archived"] };

// Actual execution state derived from real task records (never simulated).
export const AGENT_STATE: Record<string, Pair> = {
  working: ["工作中", "Working"], waiting_approval: ["等待批准", "Waiting for approval"], waiting_data: ["等待资料", "Waiting for data"],
  reviewing: ["审核中", "Reviewing"], standby: ["待命", "Standby"], paused: ["已暂停", "Paused"], not_enabled: ["未启用", "Not enabled"],
  npc: ["虚拟办公室 NPC", "Virtual office NPC"], error: ["错误", "Error"], in_meeting: ["开会中", "In a meeting"],
};
export const agentStateTone = (s: string): Tone =>
  s === "working" || s === "in_meeting" ? "info" : s === "waiting_approval" || s === "waiting_data" ? "warning" : s === "error" ? "danger" : s === "standby" ? "success" : "neutral";

export function agentState(a: { activation: string; is_npc: boolean }, counts?: { in_progress?: number; waiting_approval?: number; waiting_data?: number; under_review?: number; failing?: number; in_meeting?: number }) {
  if (a.is_npc) return "npc";
  if (a.activation === "paused" || a.activation === "archived") return "paused";
  if (a.activation !== "active") return "not_enabled";
  if (counts?.failing) return "error";
  if (counts?.in_meeting) return "in_meeting";
  if (counts?.in_progress) return "working";
  if (counts?.under_review) return "reviewing";
  if (counts?.waiting_approval) return "waiting_approval";
  if (counts?.waiting_data) return "waiting_data";
  return "standby";
}

export const LEVEL: Record<number, Pair> = {
  1: ["L1 读取及分析", "L1 Read & analyze"], 2: ["L2 准备及整理", "L2 Prepare & organize"], 3: ["L3 已批准的例行执行", "L3 Approved routine execution"], 4: ["L4 需要 Founder 批准", "L4 Founder approval"],
};

export const SHIFT: Record<string, Pair> = { morning: ["早班 08:00–16:00", "Morning 08:00–16:00"], evening: ["晚班 16:00–00:00", "Evening 16:00–00:00"], night: ["夜班 00:00–08:00", "Night 00:00–08:00"], all_day: ["24 小时值班", "On call 24h"] };

export const APPROVAL_CATEGORY: Record<string, Pair> = {
  payment: ["付款", "Payment"], refund: ["退款", "Refund"], purchase: ["采购", "Purchase"], price_change: ["修改价目表", "Price change"], discount: ["特别折扣", "Special discount"],
  marketing: ["营销活动 / 内容发布", "Marketing / content"], game_rule: ["修改游戏规则", "Game rule change"], customer_asset: ["修改客户资产", "Customer asset change"],
  data_delete: ["删除业务数据", "Delete data"], permission: ["修改权限", "Permission change"], tax: ["税务资料", "Tax information"], deployment: ["系统重大更新", "Major deployment"],
  sensitive_data: ["向第三方发送敏感资料", "Send sensitive data"], ai_budget: ["额外 AI 预算", "Extra AI budget"], other: ["其他", "Other"],
};

export const KNOWLEDGE_CATEGORY: Record<string, Pair> = {
  company: ["公司资料", "Company information"], divisions: ["品牌板块", "Business divisions"], products_services: ["产品与服务", "Products & services"],
  price_list: ["正式价目表", "Official price list"], cs_sop: ["客服 SOP", "Customer service SOP"], sales_sop: ["销售 SOP", "Sales SOP"], finance_sop: ["财务 SOP", "Finance SOP"],
  marketing_guidelines: ["营销规范", "Marketing guidelines"], brand_guidelines: ["品牌规范", "Brand guidelines"], game_rules: ["游戏规则", "Game rules"],
  membership_rules: ["会员规则", "Membership rules"], booking_rules: ["预约规则", "Booking rules"], refund_policy: ["退款政策", "Refund policy"],
  suppliers: ["供应商资料", "Supplier information"], calendar: ["公司日历", "Company calendar"], meeting_decisions: ["会议决策", "Meeting decisions"],
  faq: ["常见问题", "FAQ"], founder_preferences: ["Founder 偏好", "Founder preferences"],
};
export const ACCESS_LEVEL: Record<string, Pair> = { all_staff: ["全体员工", "All staff"], management: ["管理层", "Management"], finance: ["财务", "Finance"], owner: ["仅 Founder", "Founder only"] };

export const AUTOMATION_CATEGORY: Record<string, Pair> = {
  executive: ["管理层", "Executive"], revenue_sales: ["收入与销售", "Revenue & sales"], customer_service: ["客户服务", "Customer service"], marketing: ["营销", "Marketing"],
  finance: ["财务", "Finance"], administration: ["行政", "Administration"], dan_school: ["Dan School", "Dan School"], dan_meditate: ["Dan Meditate", "Dan Meditate"],
  dan_service: ["Dan Service", "Dan Service"], dan_merchandise: ["Dan Merchandise", "Dan Merchandise"], system_security: ["系统与安全", "System & security"],
};
export const FREQUENCY: Record<string, Pair> = { hourly: ["每小时", "Hourly"], daily: ["每天", "Daily"], weekly: ["每周一", "Weekly (Mon)"], monthly: ["每月 1 日", "Monthly"], event: ["事件触发", "On event"], shift: ["每次换班（00:00 / 08:00 / 16:00）", "Each shift change"], manual: ["手动", "Manual"] };
export const AUTOMATION_STATUS: Record<string, Pair> = { enabled: ["已启用", "Enabled"], paused: ["已暂停", "Paused"], not_enabled: ["未启用", "Not enabled"] };
export const RUN_STATUS: Record<string, Pair> = { success: ["成功", "Success"], failed: ["失败", "Failed"], skipped: ["跳过", "Skipped"], dry_run: ["测试运行", "Dry run"] };
export const AI_TIER: Record<number, Pair> = { 0: ["Tier 0 · 不用 AI", "Tier 0 · No AI"], 1: ["Tier 1 · 轻量 AI", "Tier 1 · Light AI"], 2: ["Tier 2 · 标准 AI", "Tier 2 · Standard AI"], 3: ["Tier 3 · 高级 AI", "Tier 3 · Advanced AI"] };
export const DIVISION_STATUS: Record<string, Pair> = { active: ["运营中", "Active"], paused: ["已暂停", "Paused"], archived: ["已归档", "Archived"] };

export function lbl(loc: Loc, map: Record<string | number, Pair>, key: string | number | null | undefined) {
  if (key === null || key === undefined) return "—";
  return pick(loc, map[key], String(key));
}

/** Bilingual inline text for HQ pages. */
export const tx = (loc: Loc) => (zh: string, en: string) => (loc === "zh" ? zh : en);

/** ISO timestamp `ms` milliseconds ago (kept outside components: render must stay pure). */
export function isoAgo(ms: number) { return new Date(Date.now() - ms).toISOString(); }

// Phase 3: meetings & shift handover
export const MEETING_KIND: Record<string, Pair> = {
  executive: ["管理层会议", "Executive meeting"], sales: ["销售会议", "Sales meeting"], finance: ["财务会议", "Finance meeting"],
  administration: ["行政会议", "Administration meeting"], technology: ["技术会议", "Technology meeting"], creative: ["创意会议", "Creative meeting"],
  cross_department: ["跨部门会议", "Cross-department meeting"],
};
export const MEETING_STATUS: Record<string, Pair> = { scheduled: ["已排期", "Scheduled"], in_progress: ["进行中", "In progress"], completed: ["已完成", "Completed"], cancelled: ["已取消", "Cancelled"] };
export const meetingTone = (s: string): Tone => s === "in_progress" ? "info" : s === "completed" ? "success" : s === "cancelled" ? "neutral" : "warning";
export const MEETING_PURPOSE: Record<string, Pair> = {
  share_result: ["报告", "Report"], request_information: ["索取资料", "Request info"], report_exception: ["异常", "Exception"], delegate_task: ["分派", "Delegate"],
  request_approval: ["请求批准", "Request approval"], decision: ["决定", "Decision"], resolve_conflict: ["协调", "Resolve conflict"], escalate_issue: ["上报", "Escalate"],
};
export const SHIFT_NAME: Record<string, Pair> = { morning: ["早班", "Morning shift"], evening: ["晚班", "Evening shift"], night: ["夜班", "Night shift"] };
/** Which department meeting an agent's department joins (for "call a meeting" buttons). */
export const DEPT_MEETING: Record<string, string> = {
  executive: "executive", division_management: "executive", administration: "administration", finance: "finance", sales_growth: "sales", customer_experience: "sales",
  creative_studio: "creative", technology: "technology", quality_risk: "finance", supply_chain: "administration",
};
