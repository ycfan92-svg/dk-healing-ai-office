"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "./nav";
import { can, type Role } from "@/lib/permissions";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

export function SidebarNav({ role, hq = false, onNavigate }: { role: Role; hq?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { t } = useT();
  return (
    <nav className="flex flex-col gap-5 px-3 pb-6">
      {NAV.map((group) => {
        const items = group.items.filter((i) => (i.any || (i.cap && can(role, i.cap))) && (!i.flag || hq));
        if (!items.length) return null;
        return (
          <div key={group.key}>
            <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted/80">{t(group.key)}</p>
            <ul className="space-y-0.5">
              {items.map((item) => {
                const active = pathname === item.href || (!item.exact && pathname.startsWith(item.href + "/"));
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition-colors",
                        active ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-2/70 hover:text-foreground",
                      )}
                    >
                      <Icon className={cn("size-4", active && "text-gold")} />
                      <span className="flex-1 truncate">{t(item.key)}</span>
                      {item.phase && <span className="rounded bg-surface-2 px-1 text-[9px] font-medium text-muted">P{item.phase}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

export function Sidebar({ role, hq = false }: { role: Role; hq?: boolean }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-surface lg:flex">
      <div className="flex h-14 items-center px-5">
        <Logo />
      </div>
      <div className="flex-1 overflow-y-auto pt-2">
        <SidebarNav role={role} hq={hq} />
      </div>
    </aside>
  );
}
