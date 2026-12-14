import { cn } from "@/lib/utils";
import * as React from "react";

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn("w-full text-sm", className)} {...props} />
    </div>
  );
}
export function Th({ className, align, ...props }: React.ThHTMLAttributes<HTMLTableCellElement> & { align?: "right" | "left" | "center" }) {
  return <th className={cn("border-b border-border px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-wide text-muted whitespace-nowrap", align === "right" && "text-right", align === "center" && "text-center", className)} {...props} />;
}
export function Td({ className, align, ...props }: React.TdHTMLAttributes<HTMLTableCellElement> & { align?: "right" | "left" | "center" }) {
  return <td className={cn("border-b border-border/60 px-4 py-3 align-middle", align === "right" && "text-right tabular whitespace-nowrap", align === "center" && "text-center", className)} {...props} />;
}
export function EmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-12 text-center text-sm text-muted">{children}</td>
    </tr>
  );
}
