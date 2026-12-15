import { describe, expect, it } from "vitest";
import { parseNovaCommand, taskTitle } from "@/lib/hq/nova";

const agents = [
  { employee_code: "AI-021", name: "FELIX" },
  { employee_code: "AI-013", name: "ARIA" },
  { employee_code: "AI-004", name: "KAI" },
];

describe("NOVA command routing (no AI)", () => {
  it("answers data questions from the database", () => {
    expect(parseNovaCommand("今天赚了多少钱？")).toEqual({ kind: "revenue", period: "today" });
    expect(parseNovaCommand("Dan School 昨天的收入")).toEqual({ kind: "revenue", period: "yesterday" });
    expect(parseNovaCommand("今天有哪些客户还没有付款？")).toEqual({ kind: "unpaid" });
    expect(parseNovaCommand("有哪些事情还没有完成？")).toEqual({ kind: "open_tasks" });
    expect(parseNovaCommand("帮我看看今天公司有什么事情需要处理。")).toEqual({ kind: "briefing" });
  });

  it("turns instructions into tasks for the right department", () => {
    expect(parseNovaCommand("让 Marketing Team 准备下个月的法会宣传。")).toMatchObject({ kind: "task", agentCode: "AI-013", divisionCode: "dan_service" });
    expect(parseNovaCommand("检查为什么 Dan School 今天销售下降。")).toMatchObject({ kind: "task", agentCode: "AI-010", divisionCode: "dan_school" });
    expect(parseNovaCommand("帮我准备这个月的 Accountant Report")).toMatchObject({ kind: "task", agentCode: "AI-021" });
    expect(parseNovaCommand("让 Sales Team 开会。")).toMatchObject({ kind: "task", agentCode: "AI-010", meeting: true });
  });

  it("respects explicit @mentions", () => {
    expect(parseNovaCommand("@KAI，分析 Dan School 昨天的玩家数据", agents)).toMatchObject({ kind: "task", agentCode: "AI-004" });
    expect(parseNovaCommand("@FELIX 今天收入多少", agents)).toMatchObject({ kind: "task", agentCode: "AI-021" });
  });

  it("falls back to the division manager, then NOVA", () => {
    expect(parseNovaCommand("看看水晶手链的情况")).toMatchObject({ kind: "task", agentCode: "AI-007" });
    expect(parseNovaCommand("帮我想想明年的方向")).toMatchObject({ kind: "task", agentCode: "AI-001" });
  });

  it("builds a short title without the mention", () => {
    expect(taskTitle("@ARIA，准备下星期的宣传方案")).toBe("准备下星期的宣传方案");
    expect(taskTitle("x".repeat(200)).length).toBe(80);
  });
});
