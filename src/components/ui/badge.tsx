import { cn } from "@/lib/utils";

export type Tone = "neutral" | "info" | "warning" | "success" | "danger" | "gold";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  info: "bg-info-soft text-info",
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  gold: "bg-gold-soft text-gold",
};
export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

export function statusTone(s: string | null | undefined): Tone {
  switch (s) {
    case "approved": case "paid": case "reimbursed": case "closed": case "booked": case "completed": case "resolved": case "confirmed": case "reviewed": case "matched":
      return "success";
    case "pending_approval": case "submitted": case "partially_paid": case "pending_review": case "returned_for_amendment": case "due_soon": case "needs_review": case "open": case "unclaimed": case "query":
      return "warning";
    case "rejected": case "overdue": case "void": case "cancelled": case "missing_documents": case "failed": case "refunded":
      return "danger";
    case "issued": case "unpaid": case "sent_to_accountant": case "processing_payment": case "sent": case "acknowledged": case "in_progress": case "claimed": case "processing":
      return "info";
    case "company_paid":
      return "gold";
    default:
      return "neutral";
  }
}
