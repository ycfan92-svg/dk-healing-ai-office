"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardBody } from "@/components/ui/card";
import { tx, type Loc } from "@/lib/hq/labels";
import { askNova, type NovaReply } from "./actions";

const EXAMPLES = ["今天赚了多少钱？", "今天有哪些客户还没有付款？", "有哪些事情还没有完成？", "让 Marketing Team 准备下个月的法会宣传", "@FELIX 帮我检查本月开支"];

/** "Ask NOVA": answers from the database or turns the request into a tracked task (no paid AI). */
export function NovaBox({ loc, agentName }: { loc: Loc; agentName?: string }) {
  const T = tx(loc);
  const [text, setText] = useState("");
  const [log, setLog] = useState<(NovaReply & { q: string })[]>([]);
  const [pending, start] = useTransition();
  function send(q: string) {
    const v = (agentName ? `@${agentName} ` : "") + q.trim();
    if (!q.trim()) return;
    start(async () => {
      const r = await askNova(v);
      if (!r.ok) return void toast.error(r.error);
      setLog((l) => [{ ...r.data!, q }, ...l].slice(0, 6));
      setText("");
    });
  }
  return (
    <Card className="border-gold/40">
      <CardBody className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span className="inline-flex size-7 items-center justify-center rounded-full bg-gold-soft">{agentName ? "💬" : "👩‍💼"}</span>
          {agentName ? T(`交代 ${agentName}`, `Ask ${agentName}`) : T("问 NOVA / 交代工作", "Ask NOVA / give an instruction")}
          <span className="ml-auto text-[11px] font-normal text-muted">{T("规则模式（不用 AI 费用）", "Rule mode (no AI cost)")}</span>
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={T("例如：今天赚了多少钱？ / 让 Sales Team 跟进未付款客户", "e.g. How much did we make today? / Ask Sales to follow up unpaid customers")} maxLength={2000} />
          <Button type="submit" variant="gold" disabled={pending || !text.trim()}><Send />{pending ? "…" : T("发送", "Send")}</Button>
        </form>
        {!agentName && log.length === 0 && (
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((e) => <button key={e} type="button" onClick={() => send(e)} className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted hover:border-gold hover:text-foreground">{e}</button>)}
          </div>
        )}
        {log.map((r, i) => (
          <div key={i} className="space-y-1.5 rounded-lg bg-surface-2/60 p-3 text-sm">
            <p className="text-xs text-muted">{T("你", "You")}：{r.q}</p>
            <p className="text-xs font-semibold text-gold">{r.from}</p>
            <p className="whitespace-pre-line">{r.text}</p>
            {r.link && <Link href={r.link} className="text-xs text-gold hover:underline">{r.taskId ? T("查看任务 →", "Open task →") : T("查看详情 →", "Details →")}</Link>}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}
