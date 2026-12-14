import Link from "next/link";
import { cn } from "@/lib/utils";

export function Stat({ label, value, sub, href, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string; tone?: "positive" | "negative" | "warning" }) {
  const inner = (
    <div className={cn("h-full rounded-xl border border-border bg-surface p-4 transition-colors", href && "hover:border-gold/60")}>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={cn("mt-2 text-xl font-semibold tabular tracking-tight", tone === "positive" && "text-success", tone === "negative" && "text-danger", tone === "warning" && "text-warning")}>{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
  return href ? <Link href={href} className="block">{inner}</Link> : inner;
}
