"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { APPROVAL_CATEGORY, lbl, TASK_STATUS, tx, type Loc } from "@/lib/hq/labels";
import { assignTask, commentTask, createTask, requestApproval, updateTaskStatus } from "../actions";

type Opt = { value: string; label: string };

export function NewTaskButton({ loc, agents, divisions, parentId }: { loc: Loc; agents: Opt[]; divisions: Opt[]; parentId?: string }) {
  const T = tx(loc);
  return (
    <ActionButton size="sm" variant={parentId ? "outline" : "default"} confirm={{ title: parentId ? T("新增子任务", "Add subtask") : T("新增任务", "New task") }}
      extra={[
        { name: "title", label: T("任务", "Task"), required: true },
        { name: "objective", label: T("目标 / 说明", "Objective"), type: "textarea" },
        { name: "assignee_agent_id", label: T("负责员工", "Responsible employee"), type: "select", options: agents },
        { name: "division_id", label: T("品牌", "Division"), type: "select", options: divisions },
        { name: "priority", label: T("优先级", "Priority"), type: "select", defaultValue: "normal", options: [{ value: "low", label: T("低", "Low") }, { value: "normal", label: T("普通", "Normal") }, { value: "high", label: T("高", "High") }, { value: "urgent", label: T("紧急", "Urgent") }] },
        { name: "due_date", label: T("期限", "Deadline"), type: "date" },
        { name: "deliverables", label: T("交付成果", "Deliverables"), type: "textarea" },
        { name: "requires_approval", label: T("完成前需要 Founder 批准？", "Needs Founder approval before completion?"), type: "select", defaultValue: "no", options: [{ value: "no", label: T("不需要", "No") }, { value: "yes", label: T("需要", "Yes") }] },
      ]}
      action={(v) => createTask({ ...v, ...(parentId ? { parent_task_id: parentId } : {}) })}>
      {parentId ? T("子任务", "Subtask") : T("新增任务", "New task")}
    </ActionButton>
  );
}

export function TaskStatusControl({ loc, id, status, options }: { loc: Loc; id: string; status: string; options: string[] }) {
  const T = tx(loc);
  const router = useRouter();
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Select value={to} onChange={(e) => setTo(e.target.value)} className="w-auto min-w-40">
          <option value="">{T("更改状态…", "Change status…")}</option>
          {options.filter((o) => o !== status).map((o) => <option key={o} value={o}>{lbl(loc, TASK_STATUS, o)}</option>)}
        </Select>
        <Button size="md" disabled={!to || pending} onClick={() => start(async () => {
          const r = await updateTaskStatus(id, to, note || undefined);
          if (!r.ok) return void toast.error(r.error);
          toast.success("✓"); setTo(""); setNote(""); router.refresh();
        })}>{T("确认", "Apply")}</Button>
      </div>
      {to && <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={to === "completed" ? T("完成结果 / 证据（建议填写）", "Result / completion evidence (recommended)") : T("备注（选填）", "Note (optional)")} />}
    </div>
  );
}

export function CommentBox({ loc, id }: { loc: Loc; id: string }) {
  const T = tx(loc);
  const router = useRouter();
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await commentTask(id, text); if (!r.ok) return void toast.error(r.error); setText(""); router.refresh(); }); }}>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={T("留言 / 更新进度", "Comment / progress update")} />
      <Button size="sm" type="submit" disabled={pending || !text.trim()}>{T("留言", "Comment")}</Button>
    </form>
  );
}

export function AssignSelect({ loc, id, value, agents }: { loc: Loc; id: string; value: string | null; agents: Opt[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Select value={value ?? ""} disabled={pending} aria-label={tx(loc)("负责员工", "Assignee")} onChange={(e) => {
      const v = e.target.value; if (!v) return;
      start(async () => { const r = await assignTask(id, v); if (!r.ok) toast.error(r.error); else router.refresh(); });
    }}>
      <option value="">—</option>
      {agents.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
    </Select>
  );
}

export function RequestApprovalButton({ loc, taskId }: { loc: Loc; taskId: string }) {
  const T = tx(loc);
  return (
    <ActionButton size="sm" variant="outline" confirm={{ title: T("提交 Founder 审批", "Request Founder approval"), description: T("付款、退款、采购、调价、发布营销等 L4 事项必须经 Founder 批准。拒绝后任务会停止。", "Payments, refunds, purchases, price changes, marketing releases (L4) need the Founder. Rejection stops the task.") }}
      extra={[
        { name: "title", label: T("审批事项", "What needs approval"), required: true },
        { name: "category", label: T("类别", "Category"), type: "select", required: true, defaultValue: "other", options: Object.keys(APPROVAL_CATEGORY).map((k) => ({ value: k, label: lbl(loc, APPROVAL_CATEGORY, k) })) },
        { name: "amount_myr", label: T("金额 RM（如有）", "Amount RM (if any)"), type: "number" },
        { name: "details", label: T("详情 / 理由", "Details / reason"), type: "textarea" },
      ]}
      action={(v) => requestApproval(taskId, v)}>
      {T("提交审批", "Request approval")}
    </ActionButton>
  );
}
