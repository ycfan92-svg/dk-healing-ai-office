"use client";
import { SidebarNav } from "@/components/layout/sidebar";
import type { Role } from "@/lib/permissions";

export function MoreNav({ role }: { role: Role }) {
  return <div className="-mx-3"><SidebarNav role={role} /></div>;
}
