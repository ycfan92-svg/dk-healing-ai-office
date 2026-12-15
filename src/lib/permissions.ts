// Role → capability map. UI uses this to show/hide actions; the database (RLS +
// SECURITY DEFINER workflow functions) enforces the same rules server-side.
export type Role = "owner" | "finance_admin" | "accountant" | "employee" | "customer_service";

export const ROLES: Role[] = ["owner", "finance_admin", "accountant", "employee", "customer_service"];

export type Capability =
  | "dashboard.view"
  | "expenses.view_all"
  | "expenses.create"
  | "expenses.approve"
  | "claims.create"
  | "claims.approve"
  | "claims.pay"
  | "invoices.view"
  | "invoices.manage"
  | "supplier_invoices.manage"
  | "revenue.manage"
  | "bank.manage"
  | "customers.view"
  | "customers.manage"
  | "accountant.portal"
  | "accountant.send"
  | "accountant.review"
  | "reports.export"
  | "users.manage"
  | "audit.view"
  | "settings.manage"
  | "hq.view"      // AI Headquarters (management area)
  | "hq.manage";   // Founder-only HQ decisions: AI employees, automations, AI budget, approvals

const MATRIX: Record<Role, Capability[]> = {
  owner: [
    "dashboard.view", "expenses.view_all", "expenses.create", "expenses.approve", "claims.create", "claims.approve", "claims.pay",
    "invoices.view", "invoices.manage", "supplier_invoices.manage", "revenue.manage", "bank.manage", "customers.view",
    "customers.manage", "accountant.portal", "accountant.send", "accountant.review", "reports.export", "users.manage",
    "audit.view", "settings.manage", "hq.view", "hq.manage",
  ],
  finance_admin: [
    "dashboard.view", "expenses.view_all", "expenses.create", "expenses.approve", "claims.create", "claims.approve", "claims.pay",
    "invoices.view", "invoices.manage", "supplier_invoices.manage", "revenue.manage", "bank.manage", "customers.view",
    "customers.manage", "accountant.portal", "accountant.send", "accountant.review", "reports.export", "settings.manage", "hq.view",
  ],
  accountant: ["dashboard.view", "accountant.portal", "accountant.review", "reports.export"],
  employee: ["expenses.create", "claims.create"],
  customer_service: ["invoices.view", "customers.view", "customers.manage"],
};

export function can(role: Role | null | undefined, cap: Capability): boolean {
  if (!role) return false;
  return MATRIX[role].includes(cap);
}

export function isFinance(role: Role | null | undefined) {
  return role === "owner" || role === "finance_admin";
}
