import {
  LayoutDashboard, Sparkles, Bell, ListChecks, TrendingUp, Receipt, ScanLine, HandCoins, FileText, FileInput, Landmark, UserRound,
  Building2, Store, Bot, KanbanSquare, ShieldCheck, Workflow, BookOpen, Coins, Gamepad2, MessagesSquare,
  Users, ShoppingBag, Package, BadgeCheck, Share2, Briefcase, BarChart3, CalendarCheck, Download, FolderLock, UserCog, ScrollText, Plug, Settings,
} from "lucide-react";
import type { Capability } from "@/lib/permissions";

export type NavItem = { href: string; key: string; icon: typeof LayoutDashboard; cap?: Capability; phase?: 2 | 3; any?: boolean; flag?: "hq"; exact?: boolean };
export type NavGroup = { key: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { key: "nav.workspace", items: [
    { href: "/overview", key: "nav.overview", icon: LayoutDashboard, any: true },
    { href: "/assistant", key: "nav.assistant", icon: Sparkles, cap: "dashboard.view", phase: 2 },
    { href: "/notifications", key: "nav.notifications", icon: Bell, any: true },
    { href: "/tasks", key: "nav.tasks", icon: ListChecks, any: true },
  ]},
  { key: "nav.hq", items: [
    { href: "/hq", key: "nav.hq_command", icon: Building2, cap: "hq.view", flag: "hq", exact: true },
    { href: "/hq/office", key: "nav.hq_office", icon: Gamepad2, cap: "hq.view", flag: "hq" },
    { href: "/hq/meetings", key: "nav.hq_meetings", icon: MessagesSquare, cap: "hq.view", flag: "hq" },
    { href: "/hq/divisions", key: "nav.hq_divisions", icon: Store, cap: "hq.view", flag: "hq" },
    { href: "/hq/agents", key: "nav.hq_agents", icon: Bot, cap: "hq.view", flag: "hq" },
    { href: "/hq/tasks", key: "nav.hq_tasks", icon: KanbanSquare, cap: "hq.view", flag: "hq" },
    { href: "/hq/approvals", key: "nav.hq_approvals", icon: ShieldCheck, cap: "hq.view", flag: "hq" },
    { href: "/hq/automations", key: "nav.hq_automations", icon: Workflow, cap: "hq.view", flag: "hq" },
    { href: "/hq/knowledge", key: "nav.hq_knowledge", icon: BookOpen, cap: "hq.view", flag: "hq" },
    { href: "/hq/ai-usage", key: "nav.hq_ai_usage", icon: Coins, cap: "hq.view", flag: "hq" },
  ]},
  { key: "nav.finance", items: [
    { href: "/revenue", key: "nav.revenue", icon: TrendingUp, cap: "revenue.manage" },
    { href: "/expenses", key: "nav.expenses", icon: Receipt, cap: "expenses.create" },
    { href: "/scanner", key: "nav.scanner", icon: ScanLine, cap: "expenses.create" },
    { href: "/claims", key: "nav.claims", icon: HandCoins, cap: "claims.create" },
    { href: "/sales-invoices", key: "nav.sales_invoices", icon: FileText, cap: "invoices.view" },
    { href: "/supplier-invoices", key: "nav.supplier_invoices", icon: FileInput, cap: "supplier_invoices.manage" },
    { href: "/bank", key: "nav.bank", icon: Landmark, cap: "bank.manage" },
    { href: "/founder-advances", key: "nav.founder_advances", icon: UserRound, cap: "expenses.view_all" },
  ]},
  { key: "nav.business", items: [
    { href: "/customers", key: "nav.customers", icon: Users, cap: "customers.view" },
    { href: "/orders", key: "nav.orders", icon: ShoppingBag, cap: "customers.view", phase: 3 },
    { href: "/products", key: "nav.products", icon: Package, cap: "customers.view", phase: 3 },
    { href: "/membership", key: "nav.membership", icon: BadgeCheck, cap: "customers.view", phase: 3 },
    { href: "/referrals", key: "nav.referrals", icon: Share2, cap: "customers.view", phase: 3 },
  ]},
  { key: "nav.accounting", items: [
    { href: "/accountant", key: "nav.accountant", icon: Briefcase, cap: "accountant.portal" },
    { href: "/reports", key: "nav.reports", icon: BarChart3, cap: "reports.export" },
    { href: "/closing", key: "nav.closing", icon: CalendarCheck, cap: "accountant.send" },
    { href: "/exports", key: "nav.exports", icon: Download, cap: "reports.export" },
  ]},
  { key: "nav.administration", items: [
    { href: "/documents", key: "nav.documents", icon: FolderLock, cap: "settings.manage", phase: 2 },
    { href: "/users", key: "nav.users", icon: UserCog, cap: "users.manage" },
    { href: "/audit-logs", key: "nav.audit", icon: ScrollText, cap: "audit.view" },
    { href: "/integrations", key: "nav.integrations", icon: Plug, cap: "settings.manage", phase: 3 },
    { href: "/settings", key: "nav.settings", icon: Settings, any: true },
  ]},
];
