// NOVA command understanding — Tier 0 (no paid AI). Pure functions so they can be unit tested.
// Questions that SQL can answer are answered from the database; everything else becomes a
// tracked task routed to the right AI employee.

export type NovaIntent =
  | { kind: "revenue"; period: "today" | "yesterday" | "month" }
  | { kind: "unpaid" }
  | { kind: "approvals" }
  | { kind: "open_tasks" }
  | { kind: "briefing" }
  | { kind: "task"; agentCode: string; divisionCode: string | null; meeting: boolean };

export type AgentRef = { employee_code: string; name: string };

const DIVISION_WORDS: [string, RegExp][] = [
  ["dan_school", /dan\s*school|游戏|遊戲|学堂|學堂|玩家|充值|game/i],
  ["dan_meditate", /dan\s*meditate|打坐|冥想|共修|meditat/i],
  ["dan_service", /dan\s*service|法会|法會|风水|風水|咨询|諮詢|选日子|選日子|师傅|師傅|预约|預約|feng\s*shui|dharma/i],
  ["dan_merchandise", /dan\s*merch|水晶|手链|手鍊|饰品|飾品|商品|库存|庫存|crystal|bracelet|inventory/i],
];

const DIVISION_MANAGER: Record<string, string> = { dan_school: "AI-004", dan_meditate: "AI-005", dan_service: "AI-006", dan_merchandise: "AI-007" };

// Department keywords → responsible AI employee (order matters: first match wins).
const ROUTES: [string, RegExp][] = [
  ["AI-029", /风险|風險|合规|合規|违规|違規|安全事件|重复付款|重複付款|risk|compliance|fraud/i],
  ["AI-013", /marketing|宣传|宣傳|文案|海报|海報|内容|內容|视频|視頻|影片|社交媒体|社群|小红书|小紅書|tiktok|instagram|facebook|post|content|campaign|营销|行銷|creative|设计|設計/i],
  ["AI-021", /财务|財務|开支|開支|支出|报销|報銷|claim|发票|發票|invoice|accountant|会计|會計|现金流|現金流|利润|利潤|成本|budget|预算|預算|expense|finance|收据|收據/i],
  ["AI-010", /sales|销售|銷售|报价|報價|成交|转化|轉化|业绩|業績|目标|目標|促销|促銷/i],
  ["AI-018", /客服|客户服务|客戶服務|投诉|投訴|complain|customer\s*service|售后|售後/i],
  ["AI-008", /行政|文件|合同|合约|合約|订阅|訂閱|sop|admin|日历|日曆|会议安排/i],
  ["AI-025", /自动化|自動化|automation|workflow|系统|系統|网站|網站|bug|技术|技術|website|server/i],
  ["AI-027", /采购|採購|供应商|供應商|supplier|purchase|procure/i],
  ["AI-003", /分析|数据|數據|趋势|趨勢|预测|預測|报告|報告|report|analy|trend|forecast/i],
];

/** Find an explicit @NAME mention (e.g. "@FELIX 帮我检查本月开支"). */
export function findMention(text: string, agents: AgentRef[]): AgentRef | null {
  const m = text.match(/@([A-Za-z]+)/);
  if (!m) return null;
  const name = m[1].toUpperCase();
  return agents.find((a) => a.name.toUpperCase() === name) ?? null;
}

export function detectDivision(text: string): string | null {
  for (const [code, re] of DIVISION_WORDS) if (re.test(text)) return code;
  return null;
}

export function parseNovaCommand(raw: string, agents: AgentRef[] = []): NovaIntent {
  const text = raw.trim();
  const mention = findMention(text, agents);
  const division = detectDivision(text);
  const meeting = /开会|開會|会议|會議|meeting/i.test(text);
  // Data questions answered directly (only when no specific employee was addressed and it's a question, not an instruction to prepare something)
  const isInstruction = /准备|準備|安排|制作|製作|写|寫|策划|策劃|设计|設計|prepare|draft|plan|调查|調查|为什么|為什麼|why|investigate/i.test(text);
  if (!mention && !isInstruction && !meeting) {
    if (/还没有付款|還沒有付款|未付|没付|沒付|欠款|逾期|unpaid|overdue|outstanding/i.test(text)) return { kind: "unpaid" };
    if (/赚了多少|賺了多少|收入|营业额|營業額|销售额|銷售額|revenue|sales\s*today|earn/i.test(text)) {
      const period = /昨天|昨日|yesterday/i.test(text) ? "yesterday" : /本月|这个月|這個月|month|mtd/i.test(text) ? "month" : "today";
      return { kind: "revenue", period };
    }
    if (/批准|审批|審批|approval|approve/i.test(text)) return { kind: "approvals" };
    if (/还没有完成|還沒有完成|未完成|待办|待辦|to-?do|pending\s*task|open\s*task|哪些事情还/i.test(text)) return { kind: "open_tasks" };
    if (/今天.*(事情|处理|處理|重要)|有什么事|有什麼事|简报|簡報|briefing|what.*today/i.test(text)) return { kind: "briefing" };
  }
  let agentCode = mention?.employee_code ?? null;
  if (!agentCode) {
    for (const [code, re] of ROUTES) if (re.test(text)) { agentCode = code; break; }
  }
  // A division-specific request with no department signal goes to that division's manager.
  if (!agentCode && division) agentCode = DIVISION_MANAGER[division];
  return { kind: "task", agentCode: agentCode ?? "AI-001", divisionCode: division, meeting };
}

/** Short task title from a free-form instruction. */
export function taskTitle(text: string): string {
  const t = text.replace(/@[A-Za-z]+[，,:：]?\s*/g, "").replace(/\s+/g, " ").trim();
  return t.length > 80 ? t.slice(0, 79) + "…" : t || "Founder 指令";
}
