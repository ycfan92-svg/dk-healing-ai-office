"use client";
import { SidebarNav } from "@/components/layout/sidebar";
import type { Role } from "@/lib/permissions";

export function MoreNav({ role, hq = false }: { role: Role; hq?: boolean }) {
  return <div className="-mx-3"><SidebarNav role={role} hq={hq} /></div>;
}
