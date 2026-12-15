"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useState, useTransition } from "react";
import * as DM from "@radix-ui/react-dropdown-menu";
import * as D from "@radix-ui/react-dialog";
import { Bell, Languages, LogOut, Menu, Moon, Sun, Monitor, UserRound, X } from "lucide-react";
import { setLocale, signOut } from "@/app/actions/preferences";
import { useT } from "@/lib/i18n/client";
import type { Role } from "@/lib/permissions";
import { SidebarNav } from "./sidebar";
import { Logo } from "./logo";

export function Topbar({ name, email, role, unread, hq = false }: { name: string; email: string; role: Role; unread: number; hq?: boolean }) {
  const { t, locale } = useT();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-6">
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Trigger className="rounded-lg p-2 hover:bg-surface-2 lg:hidden" aria-label="Menu"><Menu className="size-5" /></D.Trigger>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 bg-black/40 lg:hidden" />
          <D.Content className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-y-auto border-r border-border bg-surface lg:hidden">
            <D.Title className="sr-only">Menu</D.Title>
            <D.Description className="sr-only">Navigation</D.Description>
            <div className="flex h-14 items-center justify-between px-5">
              <Logo />
              <D.Close className="rounded-md p-1 text-muted" aria-label="Close"><X className="size-5" /></D.Close>
            </div>
            <SidebarNav role={role} hq={hq} onNavigate={() => setOpen(false)} />
          </D.Content>
        </D.Portal>
      </D.Root>
      <div className="lg:hidden"><Logo compact /></div>
      <div className="flex-1" />

      <button
        className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-surface-2"
        disabled={pending}
        onClick={() => start(async () => { await setLocale(locale === "zh" ? "en" : "zh"); router.refresh(); })}
        aria-label={t("common.language")}
      >
        <Languages className="size-4" />
        <span className="hidden sm:inline">{locale === "zh" ? "English" : "简体中文"}</span>
      </button>

      <button
        className="rounded-lg p-2 text-muted hover:bg-surface-2"
        onClick={() => setTheme(theme === "dark" ? "light" : theme === "light" ? "system" : "dark")}
        aria-label={t("common.theme")}
        title={t("common.theme")}
      >
        {theme === "dark" ? <Moon className="size-4" /> : theme === "light" ? <Sun className="size-4" /> : <Monitor className="size-4" />}
      </button>

      <Link href="/notifications" className="relative rounded-lg p-2 text-muted hover:bg-surface-2" aria-label={t("nav.notifications")}>
        <Bell className="size-4" />
        {unread > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-gold px-1 text-[9px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}
      </Link>

      <DM.Root>
        <DM.Trigger className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-surface-2">
          <span className="grid size-7 place-items-center rounded-full bg-surface-2 text-xs font-semibold">{((name || email).match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase()}</span>
          <span className="hidden text-left leading-tight md:block">
            <span className="block max-w-36 truncate text-xs font-medium">{name || email}</span>
            <span className="block text-[10px] text-muted">{t(`role.${role}`)}</span>
          </span>
        </DM.Trigger>
        <DM.Portal>
          <DM.Content align="end" sideOffset={6} className="z-50 min-w-52 rounded-xl border border-border bg-surface p-1 text-sm shadow-lg">
            <div className="px-3 py-2">
              <p className="truncate font-medium">{name}</p>
              <p className="truncate text-xs text-muted">{email}</p>
            </div>
            <DM.Separator className="my-1 h-px bg-border" />
            <DM.Item asChild>
              <Link href="/settings" className="flex items-center gap-2 rounded-lg px-3 py-2 outline-none hover:bg-surface-2"><UserRound className="size-4" />{t("settings.profile")}</Link>
            </DM.Item>
            <DM.Item
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-danger outline-none hover:bg-surface-2"
              onSelect={() => start(async () => { await signOut(); router.push("/login"); router.refresh(); })}
            >
              <LogOut className="size-4" />{t("common.sign_out")}
            </DM.Item>
          </DM.Content>
        </DM.Portal>
      </DM.Root>
    </header>
  );
}
