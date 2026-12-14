"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Receipt, ScanLine, HandCoins, LayoutGrid } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/permissions";

/** Mobile bottom navigation: Home · Expenses · Scan · Claims · More */
export function BottomNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const { t } = useT();
  const canExpense = role !== "accountant" && role !== "customer_service";
  const items = [
    { href: "/overview", label: t("nav.home"), icon: Home },
    canExpense ? { href: "/expenses", label: t("nav.expenses"), icon: Receipt } : { href: "/accountant", label: t("nav.accountant"), icon: Receipt },
    null,
    canExpense ? { href: "/claims", label: t("nav.claims").split(" ")[0], icon: HandCoins } : { href: "/reports", label: t("nav.reports"), icon: HandCoins },
    { href: "/more", label: t("nav.more"), icon: LayoutGrid },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden no-print">
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center">
        {items.map((item, i) =>
          item === null ? (
            <div key="scan" className="flex justify-center">
              {canExpense ? (
                <Link href="/scanner" aria-label={t("nav.scan")} className="-mt-6 grid size-14 place-items-center rounded-full bg-foreground text-background shadow-lg ring-4 ring-background">
                  <ScanLine className="size-6" />
                </Link>
              ) : <span />}
            </div>
          ) : (
            <Link key={i} href={item.href} className={cn("flex flex-col items-center gap-1 text-[10px]", pathname.startsWith(item.href) ? "text-foreground" : "text-muted")}>
              <item.icon className={cn("size-5", pathname.startsWith(item.href) && "text-gold")} />
              <span className="max-w-16 truncate">{item.label}</span>
            </Link>
          ),
        )}
      </div>
    </nav>
  );
}
