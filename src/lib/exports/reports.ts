import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { num } from "@/lib/money";
import { pgSearch, titleCase } from "@/lib/utils";
import type { Column } from "./excel";

type DB = SupabaseClient<Database>;
const LIMIT = 10000;

/** Which records a report covers. `ids` (selection) wins over the date range. */
export type Scope = {
  from?: string;
  to?: string;
  ids?: string[];
  /** list-page filters (status, q, category …) for ad-hoc exports */
  sp?: Record<string, string | undefined>;
  /** hide customer contact details (accountant / package exports) */
  redactCustomers?: boolean;
};

const label = (s: string | null | undefined) => (s ? titleCase(s) : "");

/* ------------------------------------------------------------------ expenses */
export async function loadExpenses(db: DB, s: Scope) {
  let q = db.from("v_expenses").select("*").order("transaction_date").order("ref_no").limit(LIMIT);
  const sp = s.sp ?? {};
  if (s.ids) q = q.in("id", s.ids.length ? s.ids : ["00000000-0000-0000-0000-000000000000"]);
  else {
    if (s.from) q = q.gte("transaction_date", s.from);
    if (s.to) q = q.lte("transaction_date", s.to);
    if (sp.status) q = q.eq("status", sp.status as "approved");
    else q = q.neq("status", "void");
    if (sp.q) { const x = pgSearch(sp.q); q = q.or(`vendor_name.ilike.%${x}%,ref_no.ilike.%${x}%,description.ilike.%${x}%,receipt_number.ilike.%${x}%,invoice_number.ilike.%${x}%`); }
    if (sp.category) q = q.eq("category_id", sp.category);
    if (sp.funding) q = q.eq("funding_source", sp.funding);
    if (sp.reimbursement) q = q.eq("reimbursement_state", sp.reimbursement);
    if (sp.accounting) q = q.eq("accounting_status", sp.accounting as "booked");
    if (sp.currency) q = q.eq("currency", sp.currency);
    if (sp.receipt === "missing") q = q.eq("receipt_missing", true);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}
export type ExpenseRow = Awaited<ReturnType<typeof loadExpenses>>[number];
export const expenseColumns: Column<ExpenseRow>[] = [
  { header: "Ref No", value: (r) => r.ref_no, width: 18 },
  { header: "Date", type: "date", value: (r) => r.transaction_date },
  { header: "Vendor", value: (r) => r.vendor_name, width: 26 },
  { header: "Category", value: (r) => r.category_name, width: 22 },
  { header: "Description", value: (r) => r.description, width: 32 },
  { header: "Currency", value: (r) => r.currency, width: 9 },
  { header: "Original Amount", type: "money", value: (r) => r.original_amount },
  { header: "Exchange Rate", type: "rate", value: (r) => r.exchange_rate, width: 12 },
  { header: "Amount (MYR)", type: "money", total: true, value: (r) => r.amount_myr },
  { header: "Tax (MYR)", type: "money", total: true, value: (r) => r.tax_amount_myr },
  { header: "Tax Code", value: (r) => r.tax_code, width: 10 },
  { header: "Receipt No", value: (r) => r.receipt_number },
  { header: "Invoice No", value: (r) => r.invoice_number },
  { header: "Payment Method", value: (r) => label(r.payment_method) },
  { header: "Paid By", value: (r) => r.paid_by_name },
  { header: "Funding", value: (r) => (r.funding_source === "personal" ? "Personal (claimable)" : "Company") },
  { header: "Reimbursement", value: (r) => label(r.reimbursement_state) },
  { header: "Claim Ref", value: (r) => r.claim_ref },
  { header: "Project / Event", value: (r) => r.related_project },
  { header: "Status", value: (r) => label(r.status) },
  { header: "In P&L", type: "bool", value: (r) => r.counts_in_pl },
  { header: "Receipt Missing", type: "bool", value: (r) => r.receipt_missing },
  { header: "AI Extracted", type: "bool", value: (r) => r.ai_extracted },
  { header: "Accounting Status", value: (r) => label(r.accounting_status) },
  { header: "Accounting Code", value: (r) => r.accounting_code },
  { header: "Accountant Remarks", value: (r) => r.accountant_remarks, width: 30 },
  { header: "Void Reason", value: (r) => r.void_reason, width: 24 },
];

/* -------------------------------------------------------------------- claims */
export async function loadClaims(db: DB, s: Scope) {
  let q = db.from("claims").select("*").order("submitted_at", { nullsFirst: false }).order("ref_no").limit(LIMIT);
  const sp = s.sp ?? {};
  if (s.ids) q = q.in("id", s.ids.length ? s.ids : ["00000000-0000-0000-0000-000000000000"]);
  else {
    if (s.from) q = q.gte("period_end", s.from);
    if (s.to) q = q.lte("period_start", s.to);
    if (sp.status === "approved") q = q.in("status", ["approved", "sent_to_accountant", "processing_payment"]);
    else if (sp.status) q = q.eq("status", sp.status as "draft");
    if (sp.type) q = q.eq("claim_type", sp.type);
    if (sp.q) { const x = pgSearch(sp.q); q = q.or(`ref_no.ilike.%${x}%,claimant_name.ilike.%${x}%,payment_reference.ilike.%${x}%`); }
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}
export type ClaimRow = Awaited<ReturnType<typeof loadClaims>>[number];
export const claimColumns: Column<ClaimRow>[] = [
  { header: "Claim No", value: (r) => r.ref_no, width: 18 },
  { header: "Claimant", value: (r) => r.claimant_name, width: 22 },
  { header: "Department", value: (r) => r.department },
  { header: "Type", value: (r) => (r.claim_type === "director_advance" ? "Director advance" : "Reimbursement") },
  { header: "Period From", type: "date", value: (r) => r.period_start },
  { header: "Period To", type: "date", value: (r) => r.period_end },
  { header: "Items", type: "number", value: (r) => r.item_count, width: 8 },
  { header: "Total (MYR)", type: "money", total: true, value: (r) => r.total_amount },
  { header: "Status", value: (r) => label(r.status) },
  { header: "Submitted", type: "datetime", value: (r) => r.submitted_at },
  { header: "Approved", type: "datetime", value: (r) => r.approved_at },
  { header: "Reimbursed", type: "datetime", value: (r) => r.reimbursed_at },
  { header: "Payment Reference", value: (r) => r.payment_reference },
  { header: "Bank", value: (r) => r.bank_name },
  { header: "Advance Treatment", value: (r) => r.advance_treatment, width: 26 },
  { header: "Accounting Status", value: (r) => label(r.accounting_status) },
  { header: "Accounting Code", value: (r) => r.accounting_code },
  { header: "Accountant Remarks", value: (r) => r.accountant_remarks, width: 30 },
];

/* ------------------------------------------------------------ sales invoices */
export async function loadSalesInvoices(db: DB, s: Scope) {
  let q = db.from("v_sales_invoices").select("*").neq("status", "draft").order("invoice_date").order("ref_no").limit(LIMIT);
  const sp = s.sp ?? {};
  if (s.ids) q = q.in("id", s.ids.length ? s.ids : ["00000000-0000-0000-0000-000000000000"]);
  else {
    if (s.from) q = q.gte("invoice_date", s.from);
    if (s.to) q = q.lte("invoice_date", s.to);
    if (sp.status === "outstanding") q = q.in("status", ["issued", "unpaid", "partially_paid"]);
    else if (sp.status) q = q.eq("effective_status", sp.status);
    if (sp.currency) q = q.eq("currency", sp.currency);
    if (sp.q) { const x = pgSearch(sp.q); q = q.or(`ref_no.ilike.%${x}%,customer_name.ilike.%${x}%,customer_email.ilike.%${x}%`); }
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}
export type SalesRow = Awaited<ReturnType<typeof loadSalesInvoices>>[number];
export function salesColumns(redact = false): Column<SalesRow>[] {
  const cols: Column<SalesRow>[] = [
    { header: "Invoice No", value: (r) => r.ref_no, width: 18 },
    { header: "Invoice Date", type: "date", value: (r) => r.invoice_date },
    { header: "Due Date", type: "date", value: (r) => r.due_date },
    { header: "Customer", value: (r) => r.customer_name, width: 24 },
  ];
  if (!redact) cols.push({ header: "Customer Email", value: (r) => r.customer_email, width: 24 });
  cols.push(
    { header: "Customer TIN", value: (r) => r.customer_tin },
    { header: "Business Unit", value: (r) => r.business_unit_name },
    { header: "Currency", value: (r) => r.currency, width: 9 },
    { header: "Subtotal", type: "money", value: (r) => r.subtotal },
    { header: "Discount", type: "money", value: (r) => r.discount_total },
    { header: "Tax", type: "money", value: (r) => r.tax_total },
    { header: "Total", type: "money", value: (r) => r.total },
    { header: "Exchange Rate", type: "rate", value: (r) => r.exchange_rate, width: 12 },
    { header: "Total (MYR)", type: "money", total: true, value: (r) => r.total_myr },
    { header: "Paid", type: "money", value: (r) => r.amount_paid },
    { header: "Refunded", type: "money", value: (r) => r.amount_refunded },
    { header: "Balance Due", type: "money", value: (r) => r.balance_due },
    { header: "Status", value: (r) => label(r.effective_status) },
    { header: "e-Invoice Status", value: (r) => (r.einvoice_status === "validated" ? "LHDN validated" : `Not validated (${label(r.einvoice_status)})`) },
    { header: "e-Invoice UUID", value: (r) => r.einvoice_uuid },
    { header: "Cancel Reason", value: (r) => r.cancel_reason },
    { header: "Accounting Status", value: (r) => label(r.accounting_status) },
    { header: "Accounting Code", value: (r) => r.accounting_code },
  );
  return cols;
}

/* --------------------------------------------------------- supplier invoices */
export async function loadSupplierInvoices(db: DB, s: Scope) {
  let q = db.from("v_supplier_invoices").select("*").order("invoice_date").order("ref_no").limit(LIMIT);
  const sp = s.sp ?? {};
  if (s.ids) q = q.in("id", s.ids.length ? s.ids : ["00000000-0000-0000-0000-000000000000"]);
  else {
    if (s.from) q = q.gte("invoice_date", s.from);
    if (s.to) q = q.lte("invoice_date", s.to);
    if (sp.status === "due") q = q.in("effective_status", ["overdue", "due_soon"]);
    else if (sp.status) q = q.eq("effective_status", sp.status);
    if (sp.q) { const x = pgSearch(sp.q); q = q.or(`supplier_name.ilike.%${x}%,supplier_invoice_number.ilike.%${x}%,ref_no.ilike.%${x}%`); }
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}
export type SupplierRow = Awaited<ReturnType<typeof loadSupplierInvoices>>[number];
export const supplierColumns: Column<SupplierRow>[] = [
  { header: "Ref No", value: (r) => r.ref_no, width: 18 },
  { header: "Supplier", value: (r) => r.supplier_name, width: 24 },
  { header: "Supplier Invoice No", value: (r) => r.supplier_invoice_number },
  { header: "Supplier TIN", value: (r) => r.supplier_tin },
  { header: "Invoice Date", type: "date", value: (r) => r.invoice_date },
  { header: "Due Date", type: "date", value: (r) => r.due_date },
  { header: "Category", value: (r) => r.category_name },
  { header: "Description", value: (r) => r.description, width: 28 },
  { header: "Currency", value: (r) => r.currency, width: 9 },
  { header: "Total", type: "money", value: (r) => r.total_amount },
  { header: "Tax", type: "money", value: (r) => r.tax_amount },
  { header: "Total (MYR)", type: "money", total: true, value: (r) => r.total_myr },
  { header: "Paid", type: "money", value: (r) => r.amount_paid },
  { header: "Outstanding", type: "money", value: (r) => r.outstanding_amount },
  { header: "Status", value: (r) => label(r.effective_status) },
  { header: "Linked Expense", type: "bool", value: (r) => !!r.expense_id },
  { header: "Accounting Status", value: (r) => label(r.accounting_status) },
  { header: "Accounting Code", value: (r) => r.accounting_code },
];

/* ------------------------------------------------------------------- revenue */
export async function loadIncome(db: DB, s: Scope) {
  let q = db.from("income_records").select("*, business_units(name), financial_accounts:deposit_account_id(name)").order("income_date").order("ref_no").limit(LIMIT);
  const sp = s.sp ?? {};
  if (s.ids) q = q.in("id", s.ids.length ? s.ids : ["00000000-0000-0000-0000-000000000000"]);
  else {
    if (s.from) q = q.gte("income_date", s.from);
    if (s.to) q = q.lte("income_date", s.to);
    if (sp.void !== "1") q = q.eq("is_void", false);
    if (sp.unit) q = q.eq("business_unit_id", sp.unit);
    if (sp.q) { const x = pgSearch(sp.q); q = q.or(`ref_no.ilike.%${x}%,customer_name.ilike.%${x}%,description.ilike.%${x}%,order_reference.ilike.%${x}%`); }
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}
export type IncomeRow = Awaited<ReturnType<typeof loadIncome>>[number];
export const incomeColumns: Column<IncomeRow>[] = [
  { header: "Ref No", value: (r) => r.ref_no, width: 18 },
  { header: "Date", type: "date", value: (r) => r.income_date },
  { header: "Business Unit", value: (r) => (r.business_units as { name: string } | null)?.name },
  { header: "Customer", value: (r) => r.customer_name, width: 22 },
  { header: "Description", value: (r) => r.description, width: 28 },
  { header: "Source", value: (r) => label(r.source) },
  { header: "Invoice", value: (r) => (r.invoice_id ? "Yes" : "") },
  { header: "Currency", value: (r) => r.currency, width: 9 },
  { header: "Amount", type: "money", value: (r) => r.amount },
  { header: "Exchange Rate", type: "rate", value: (r) => r.exchange_rate, width: 12 },
  { header: "Amount (MYR)", type: "money", total: true, value: (r) => (r.is_void ? 0 : r.amount_myr) },
  { header: "Gateway Fee", type: "money", total: true, value: (r) => (r.is_void ? 0 : r.gateway_fee) },
  { header: "Commission", type: "money", total: true, value: (r) => (r.is_void ? 0 : r.commission) },
  { header: "Payment Method", value: (r) => label(r.payment_method) },
  { header: "Payment Reference", value: (r) => r.payment_reference },
  { header: "Order Reference", value: (r) => r.order_reference },
  { header: "Referral Code", value: (r) => r.referral_code },
  { header: "Deposit Account", value: (r) => (r.financial_accounts as { name: string } | null)?.name },
  { header: "Void", type: "bool", value: (r) => r.is_void },
  { header: "Void Reason", value: (r) => r.void_reason },
  { header: "Accounting Status", value: (r) => label(r.accounting_status) },
];

/* ---------------------------------------------------------- payments received */
export async function loadPayments(db: DB, s: Scope) {
  let q = db.from("invoice_payments").select("*, sales_invoices(ref_no, customer_name, currency, exchange_rate)").order("payment_date").limit(LIMIT);
  if (s.ids) q = q.in("invoice_id", s.ids.length ? s.ids : ["00000000-0000-0000-0000-000000000000"]);
  else {
    if (s.from) q = q.gte("payment_date", s.from);
    if (s.to) q = q.lte("payment_date", s.to);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}
export type PaymentRow = Awaited<ReturnType<typeof loadPayments>>[number];
type InvMini = { ref_no: string; customer_name: string; currency: string; exchange_rate: number } | null;
export const paymentColumns: Column<PaymentRow>[] = [
  { header: "Receipt No", value: (r) => r.receipt_no, width: 18 },
  { header: "Date", type: "date", value: (r) => r.payment_date },
  { header: "Invoice No", value: (r) => (r.sales_invoices as InvMini)?.ref_no },
  { header: "Customer", value: (r) => (r.sales_invoices as InvMini)?.customer_name, width: 22 },
  { header: "Kind", value: (r) => label(r.kind) },
  { header: "Currency", value: (r) => (r.sales_invoices as InvMini)?.currency, width: 9 },
  { header: "Amount", type: "money", value: (r) => (r.kind === "refund" ? -num(r.amount) : r.amount) },
  {
    header: "Amount (MYR)", type: "money", total: true,
    value: (r) => (r.is_void ? 0 : Math.round((r.kind === "refund" ? -1 : 1) * num(r.amount) * num((r.sales_invoices as InvMini)?.exchange_rate ?? 1) * 100) / 100),
  },
  { header: "Gateway Fee", type: "money", value: (r) => r.gateway_fee },
  { header: "Method", value: (r) => label(r.method) },
  { header: "Reference", value: (r) => r.reference },
  { header: "Void", type: "bool", value: (r) => r.is_void },
  { header: "Void Reason", value: (r) => r.void_reason },
];

/* --------------------------------------------------------------- bank & cash */
export async function loadBankTransactions(db: DB, s: Scope) {
  let q = db.from("bank_transactions").select("*, financial_accounts(name, currency, account_type)").order("transaction_date").order("ref_no").limit(LIMIT);
  const sp = s.sp ?? {};
  if (s.ids) q = q.in("id", s.ids.length ? s.ids : ["00000000-0000-0000-0000-000000000000"]);
  else {
    if (s.from) q = q.gte("transaction_date", s.from);
    if (s.to) q = q.lte("transaction_date", s.to);
    if (sp.account) q = q.eq("account_id", sp.account);
    if (sp.void !== "1") q = q.eq("is_void", false);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}
export type BankRow = Awaited<ReturnType<typeof loadBankTransactions>>[number];
type AccMini = { name: string; currency: string; account_type: string } | null;
export const bankColumns: Column<BankRow>[] = [
  { header: "Ref No", value: (r) => r.ref_no, width: 18 },
  { header: "Date", type: "date", value: (r) => r.transaction_date },
  { header: "Account", value: (r) => (r.financial_accounts as AccMini)?.name, width: 20 },
  { header: "Currency", value: (r) => (r.financial_accounts as AccMini)?.currency, width: 9 },
  { header: "Description", value: (r) => r.description, width: 30 },
  { header: "Money In", type: "money", total: true, value: (r) => (r.direction === "in" && !r.is_void ? r.amount : null) },
  { header: "Money Out", type: "money", total: true, value: (r) => (r.direction === "out" && !r.is_void ? r.amount : null) },
  { header: "Transfer (not income/expense)", type: "bool", value: (r) => r.is_transfer, width: 14 },
  { header: "Source", value: (r) => label(r.source) },
  { header: "Matched To", value: (r) => label(r.matched_type) },
  { header: "Reference", value: (r) => r.reference },
  { header: "Void", type: "bool", value: (r) => r.is_void },
];

/* ---------------------------------------------------------- founder advances */
/** Personal payments by directors for company expenses, with their claim state. */
export async function loadFounderAdvances(db: DB, s: Scope) {
  const { data: directors } = await db.from("profiles").select("id").eq("is_director", true);
  const ids = (directors ?? []).map((d) => d.id);
  if (!ids.length) return [];
  let q = db.from("v_expenses").select("*").eq("funding_source", "personal").in("paid_by", ids).in("status", ["approved", "pending_approval", "draft"]).order("transaction_date").limit(LIMIT);
  if (s.ids) q = q.in("id", s.ids.length ? s.ids : ["00000000-0000-0000-0000-000000000000"]);
  else {
    if (s.from) q = q.gte("transaction_date", s.from);
    if (s.to) q = q.lte("transaction_date", s.to);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}
export const founderColumns: Column<ExpenseRow>[] = [
  { header: "Ref No", value: (r) => r.ref_no, width: 18 },
  { header: "Date", type: "date", value: (r) => r.transaction_date },
  { header: "Director", value: (r) => r.paid_by_name, width: 20 },
  { header: "Vendor", value: (r) => r.vendor_name, width: 24 },
  { header: "Category", value: (r) => r.category_name },
  { header: "Description", value: (r) => r.description, width: 28 },
  { header: "Amount (MYR)", type: "money", total: true, value: (r) => r.amount_myr },
  { header: "Expense Status", value: (r) => label(r.status) },
  { header: "Claim Ref", value: (r) => r.claim_ref },
  { header: "Claim Status", value: (r) => label(r.claim_status) },
  { header: "Repayment", value: (r) => (r.reimbursement_state === "reimbursed" ? "Repaid" : "Outstanding (owed to director)") },
  { header: "Outstanding (MYR)", type: "money", total: true, value: (r) => (r.reimbursement_state === "reimbursed" ? 0 : r.amount_myr) },
];

/* ------------------------------------------------------------- outstanding */
export async function loadOutstanding(db: DB) {
  const [{ data: ar }, { data: ap }] = await Promise.all([
    db.from("v_sales_invoices").select("ref_no, customer_name, invoice_date, due_date, currency, total, balance_due, exchange_rate, effective_status").in("status", ["issued", "unpaid", "partially_paid"]).order("due_date"),
    db.from("v_supplier_invoices").select("ref_no, supplier_name, invoice_date, due_date, currency, total_amount, outstanding_amount, exchange_rate, effective_status").in("payment_status", ["unpaid", "partially_paid"]).order("due_date"),
  ]);
  type O = { kind: string; ref: string; party: string; date: string; due: string | null; currency: string; total: number; outstanding: number; outstanding_myr: number; status: string };
  const rows: O[] = [
    ...(ar ?? []).map((r) => ({ kind: "Receivable (customer)", ref: r.ref_no ?? "", party: r.customer_name ?? "", date: r.invoice_date ?? "", due: r.due_date, currency: r.currency ?? "MYR", total: num(r.total), outstanding: num(r.balance_due), outstanding_myr: Math.round(num(r.balance_due) * num(r.exchange_rate) * 100) / 100, status: r.effective_status ?? "" })),
    ...(ap ?? []).map((r) => ({ kind: "Payable (supplier)", ref: r.ref_no ?? "", party: r.supplier_name ?? "", date: r.invoice_date ?? "", due: r.due_date, currency: r.currency ?? "MYR", total: num(r.total_amount), outstanding: num(r.outstanding_amount), outstanding_myr: Math.round(num(r.outstanding_amount) * num(r.exchange_rate) * 100) / 100, status: r.effective_status ?? "" })),
  ];
  return rows;
}
export type OutstandingRow = Awaited<ReturnType<typeof loadOutstanding>>[number];
export const outstandingColumns: Column<OutstandingRow>[] = [
  { header: "Type", value: (r) => r.kind, width: 20 },
  { header: "Ref No", value: (r) => r.ref, width: 18 },
  { header: "Customer / Supplier", value: (r) => r.party, width: 24 },
  { header: "Invoice Date", type: "date", value: (r) => r.date },
  { header: "Due Date", type: "date", value: (r) => r.due },
  { header: "Currency", value: (r) => r.currency, width: 9 },
  { header: "Total", type: "money", value: (r) => r.total },
  { header: "Outstanding", type: "money", value: (r) => r.outstanding },
  { header: "Outstanding (MYR)", type: "money", value: (r) => r.outstanding_myr },
  { header: "Status", value: (r) => label(r.status) },
];

/* ------------------------------------------------------------ P&L figures */
export async function loadPnl(db: DB, from: string, to: string) {
  const [rev, exp, inc] = await Promise.all([
    db.rpc("revenue_by_business_unit", { p_from: from, p_to: to }),
    db.rpc("expense_by_category", { p_from: from, p_to: to }),
    db.from("income_records").select("gateway_fee, commission").eq("is_void", false).gte("income_date", from).lte("income_date", to).limit(LIMIT),
  ]);
  if (rev.error) throw new Error(rev.error.message);
  if (exp.error) throw new Error(exp.error.message);
  const fees = (inc.data ?? []).reduce((a, r) => a + num(r.gateway_fee), 0);
  const commission = (inc.data ?? []).reduce((a, r) => a + num(r.commission), 0);
  return { revenue: rev.data ?? [], expenses: exp.data ?? [], fees, commission };
}
