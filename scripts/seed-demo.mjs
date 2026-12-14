#!/usr/bin/env node
// DEMO DATA ONLY — for local testing / staff training. Never run against production.
// Every record created here is clearly labelled "[DEMO]" so it cannot be mistaken for real business data.
// Usage: node --env-file=.env.local scripts/seed-demo.mjs <owner-email> <owner-password>
import { createClient } from "@supabase/supabase-js";

const [email, password] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!email || !password || !url || !anon || !secret) {
  console.error("Usage: node --env-file=.env.local scripts/seed-demo.mjs <owner-email> <owner-password>");
  process.exit(1);
}
if (!/localhost|127\.0\.0\.1/.test(url) && process.env.ALLOW_DEMO_SEED !== "yes") {
  console.error("Refusing to seed demo data into a non-local database. Set ALLOW_DEMO_SEED=yes to override (staging only).");
  process.exit(1);
}
const admin = createClient(url, secret, { auth: { persistSession: false } });
const db = createClient(url, anon, { auth: { persistSession: false } });
const { error: signErr } = await db.auth.signInWithPassword({ email, password });
if (signErr) throw signErr;
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

const today = new Date();
const ym = (m) => { const d = new Date(today.getFullYear(), today.getMonth() + m, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const last = ym(-1);

// accountant user (demo)
const accEmail = "demo.accountant@dk.test";
const { data: list } = await admin.auth.admin.listUsers();
if (!list.users.find((u) => u.email === accEmail)) {
  ok(await admin.auth.admin.createUser({ email: accEmail, password: "Demo-Accountant-2026", email_confirm: true, user_metadata: { full_name: "[DEMO] Accountant" }, app_metadata: { role: "accountant" } }), "accountant");
}

const cats = ok(await db.from("expense_categories").select("id, name"), "categories");
const units = ok(await db.from("business_units").select("id, name"), "units");
const cat = (n) => cats.find((c) => c.name.toLowerCase().includes(n))?.id ?? cats[0].id;

const acct = ok(await db.from("financial_accounts").insert({ name: "[DEMO] Maybank Current", account_type: "bank", currency: "MYR", bank_name: "Maybank", account_number_last4: "0000", opening_balance: 10000, opening_date: `${last}-01`, notes: "DEMO account" }).select("id").single(), "account");

const me = (await db.auth.getUser()).data.user.id;
const exps = [
  { vendor_name: "[DEMO] Grab", description: "[DEMO] Client visit transport", amount: 38.5, cat: "transport", day: "05", funding: "company" },
  { vendor_name: "[DEMO] Office Supplies Sdn Bhd", description: "[DEMO] Printer paper", amount: 120, cat: "office", day: "09", funding: "company" },
  { vendor_name: "[DEMO] Shopee", description: "[DEMO] Crystal display stands", amount: 256.9, cat: "", day: "14", funding: "personal" },
];
for (const e of exps) {
  const row = ok(await db.from("expenses").insert({
    transaction_date: `${last}-${e.day}`, vendor_name: e.vendor_name, description: e.description, category_id: cat(e.cat), currency: "MYR",
    original_amount: e.amount, exchange_rate: 1, payment_method: e.funding === "company" ? "bank_transfer" : "credit_card",
    funding_source: e.funding, paid_by: me, payment_account_id: e.funding === "company" ? acct.id : null, receipt_missing: true, status: "pending_approval",
  }).select("id").single(), "expense");
  ok(await db.rpc("expense_decide", { p_expense: row.id, p_approve: true }), "approve");
}

const inv = ok(await db.from("sales_invoices").insert({
  customer_name: "[DEMO] Customer", invoice_date: `${last}-10`, due_date: `${last}-24`, currency: "MYR", exchange_rate: 1, business_unit_id: units[0]?.id, notes: "DEMO invoice",
}).select("id").single(), "invoice");
ok(await db.from("sales_invoice_items").insert({ invoice_id: inv.id, position: 1, description: "[DEMO] Consultation session", quantity: 1, unit_price: 500 }), "items");
ok(await db.rpc("issue_sales_invoice", { p_invoice: inv.id }), "issue");
ok(await db.from("invoice_payments").insert({ invoice_id: inv.id, kind: "payment", payment_date: `${last}-12`, amount: 500, method: "bank_transfer", reference: "DEMO-REF-1", deposit_account_id: acct.id }), "payment");

ok(await db.from("supplier_invoices").insert({
  supplier_name: "[DEMO] Crystal Wholesale", supplier_invoice_number: `DEMO-${Date.now() % 100000}`, invoice_date: `${last}-03`, due_date: `${last}-28`,
  category_id: cat("inventory"), description: "[DEMO] Amethyst stock", currency: "MYR", exchange_rate: 1, total_amount: 800,
}), "supplier invoice");

console.log(`Demo data created for ${last} (all labelled [DEMO]). Demo accountant: ${accEmail} / Demo-Accountant-2026`);
