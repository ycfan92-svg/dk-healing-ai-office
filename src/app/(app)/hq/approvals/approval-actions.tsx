"use client";
import { ActionButton } from "@/components/action-button";
import { APPROVAL_CATEGORY, lbl, tx, type Loc } from "@/lib/hq/labels";
import { decideApproval, requestApproval } from "../actions";

export function DecideButtons({ loc, id }: { loc: Loc; id: string }) {
  const T = tx(loc);
  return (
    <div className="flex gap-2">
      <ActionButton size="sm" variant="gold" confirm={{ title: T("批准这项请求？", "Approve this request?") }} note={{ label: T("备注（选填）", "Note (optional)") }} action={(v) => decideApproval(id, true, v.note)}>{T("批准", "Approve")}</ActionButton>
      <ActionButton size="sm" variant="outline" confirm={{ title: T("拒绝这项请求？", "Reject this request?"), description: T("拒绝后相关任务会停止，任何对外操作都不会继续。", "The related task stops; no external action continues.") }} note={{ label: T("拒绝原因", "Reason"), required: true }} action={(v) => decideApproval(id, false, v.note)}>{T("拒绝", "Reject")}</ActionButton>
    </div>
  );
}

export function NewApprovalButton({ loc }: { loc: Loc }) {
  const T = tx(loc);
  return (
    <ActionButton size="sm" variant="outline" confirm={{ title: T("新增审批事项", "New approval request") }}
      extra={[
        { name: "title", label: T("审批事项", "What needs approval"), required: true },
        { name: "category", label: T("类别", "Category"), type: "select", required: true, defaultValue: "other", options: Object.keys(APPROVAL_CATEGORY).map((k) => ({ value: k, label: lbl(loc, APPROVAL_CATEGORY, k) })) },
        { name: "amount_myr", label: T("金额 RM（如有）", "Amount RM (if any)"), type: "number" },
        { name: "details", label: T("详情", "Details"), type: "textarea" },
      ]}
      action={(v) => requestApproval(null, v)}>
      {T("新增审批", "New request")}
    </ActionButton>
  );
}
