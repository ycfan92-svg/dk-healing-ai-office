// Mirror of the claim workflow in public.claim_transition (database is the source of truth).
import type { Role } from "./permissions";

export type ClaimStatus =
  | "draft" | "submitted" | "pending_approval" | "approved" | "sent_to_accountant" | "processing_payment"
  | "reimbursed" | "closed" | "rejected" | "returned_for_amendment" | "missing_documents" | "cancelled";

export const CLAIM_FLOW: ClaimStatus[] = [
  "draft", "submitted", "pending_approval", "approved", "sent_to_accountant", "processing_payment", "reimbursed", "closed",
];

export type ClaimAction = { to: ClaimStatus; label: string; needsNote?: boolean; needsPayment?: boolean; tone?: "primary" | "danger" | "default" };

export function availableClaimActions(
  status: ClaimStatus,
  ctx: { role: Role; isClaimant: boolean; itemCount: number },
): ClaimAction[] {
  const fin = ctx.role === "owner" || ctx.role === "finance_admin";
  const acc = ctx.role === "accountant";
  const actions: ClaimAction[] = [];
  const editable = ["draft", "returned_for_amendment", "missing_documents"].includes(status);
  if (editable && (ctx.isClaimant || fin) && ctx.itemCount > 0) actions.push({ to: "pending_approval", label: "submit", tone: "primary" });
  if (status === "pending_approval" && fin && (!ctx.isClaimant || ctx.role === "owner")) {
    actions.push({ to: "approved", label: "approve", tone: "primary" });
    actions.push({ to: "returned_for_amendment", label: "return", needsNote: true });
    actions.push({ to: "rejected", label: "reject", needsNote: true, tone: "danger" });
  }
  if (["pending_approval", "approved", "sent_to_accountant"].includes(status) && (fin || acc))
    actions.push({ to: "missing_documents", label: "missing_documents", needsNote: true });
  if (status === "approved" && fin) actions.push({ to: "sent_to_accountant", label: "send_to_accountant" });
  if (["approved", "sent_to_accountant"].includes(status) && fin) actions.push({ to: "processing_payment", label: "processing_payment" });
  if (["approved", "sent_to_accountant", "processing_payment"].includes(status) && fin)
    actions.push({ to: "reimbursed", label: "mark_reimbursed", needsPayment: true, tone: "primary" });
  if (status === "reimbursed" && fin) actions.push({ to: "closed", label: "close" });
  if (["draft", "pending_approval", "returned_for_amendment", "missing_documents"].includes(status) && (ctx.isClaimant || fin))
    actions.push({ to: "cancelled", label: "cancel", tone: "danger" });
  return actions;
}

export function claimStatusTone(s: string): "neutral" | "info" | "warning" | "success" | "danger" {
  if (["approved", "sent_to_accountant", "processing_payment"].includes(s)) return "info";
  if (["reimbursed", "closed"].includes(s)) return "success";
  if (["rejected", "cancelled"].includes(s)) return "danger";
  if (["pending_approval", "submitted", "returned_for_amendment", "missing_documents"].includes(s)) return "warning";
  return "neutral";
}
