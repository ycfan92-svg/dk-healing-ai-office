"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runAutomation } from "../actions";

/** Calls a department meeting now (same rule as the schedule; no AI cost). */
export function CallMeetingButton({ kind, label, size = "sm", variant = "outline" }: { kind: string; label: string; size?: "sm" | "md"; variant?: "outline" | "gold" | "default" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button size={size} variant={variant} disabled={pending} onClick={() => start(async () => {
      const r = await runAutomation(kind === "handover" ? "shift_handover" : `meeting_${kind}`, false);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(r.data!.message);
      router.push(kind === "handover" ? "/hq/meetings?view=handover" : "/hq/meetings");
      router.refresh();
    })}><MessagesSquare />{label}</Button>
  );
}
