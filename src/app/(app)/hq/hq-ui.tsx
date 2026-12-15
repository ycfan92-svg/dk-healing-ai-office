import Link from "next/link";
import { Database } from "lucide-react";
import { requireCapability } from "@/lib/auth";
import { getHqStatus } from "@/lib/hq/server";
import { getLocale } from "@/lib/i18n/server";
import { tx, type Loc } from "@/lib/hq/labels";
import type { Capability } from "@/lib/permissions";
import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Common guard for HQ pages: permission + "has the database upgrade been run?" */
export async function hqPage(cap: Capability = "hq.view") {
  const s = await requireCapability(cap);
  const st = await getHqStatus();
  const loc = (await getLocale()) as Loc;
  return { s, loc, T: tx(loc), ready: st.installed && !!st.flags.hq, installed: st.installed, flags: st.flags };
}

export function HqNotInstalled({ loc, installed }: { loc: Loc; installed: boolean }) {
  const T = tx(loc);
  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <CardBody className="space-y-3 text-sm">
          <p className="flex items-center gap-2 font-semibold"><Database className="size-4 text-gold" />{installed ? T("AI 总部已关闭", "AI Headquarters is turned off") : T("需要先升级数据库", "Database upgrade needed")}</p>
          {installed
            ? <p className="text-muted">{T("Founder 可以在 AI 成本页面的功能开关重新开启。", "The Founder can turn it back on under AI Cost → feature flags.")}</p>
            : <p className="text-muted">{T("请在 Supabase → SQL Editor 运行 supabase/deploy/upgrade_hq_phase1.sql（一次即可）。现有财务功能不受影响。", "Run supabase/deploy/upgrade_hq_phase1.sql once in Supabase → SQL Editor. Existing finance features are not affected.")}</p>}
        </CardBody>
      </Card>
    </div>
  );
}

export function Avatar({ avatar, color, size = "md", className }: { avatar: string; color?: string | null; size?: "sm" | "md" | "lg"; className?: string }) {
  const s = size === "sm" ? "size-7 text-sm" : size === "lg" ? "size-14 text-3xl" : "size-9 text-lg";
  const isUrl = /^https:\/\//.test(avatar);
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full", s, className)} style={{ background: `${color ?? "#b8955a"}22`, boxShadow: `inset 0 0 0 1.5px ${color ?? "#b8955a"}66` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- avatar URLs are arbitrary https images */}
      {isUrl ? <img src={avatar} alt="" className="size-full object-cover" /> : <span aria-hidden>{avatar}</span>}
    </span>
  );
}

export function AgentChip({ a, href = true }: { a: { id: string; name: string; avatar: string; avatar_color?: string | null } | null | undefined; href?: boolean }) {
  if (!a) return <span className="text-muted">—</span>;
  const inner = <span className="inline-flex items-center gap-1.5"><Avatar avatar={a.avatar} color={a.avatar_color} size="sm" /><span className="font-medium">{a.name}</span></span>;
  return href ? <Link href={`/hq/agents/${a.id}`} className="hover:text-gold">{inner}</Link> : inner;
}

export function SubNav({ items, active }: { items: { href: string; label: string }[]; active: string }) {
  return (
    <div className="mb-4 flex flex-wrap gap-1.5">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className={cn("rounded-full border px-3 py-1 text-xs", active === i.href ? "border-gold bg-gold-soft text-gold" : "border-border text-muted hover:text-foreground")}>{i.label}</Link>
      ))}
    </div>
  );
}
