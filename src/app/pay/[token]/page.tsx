import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatMoney, num } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Invoice payment", robots: { index: false, follow: false } };

// Public payment page for a customer. Shows only what is printed on the invoice itself.
export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f-]{32,36}$/i.test(token) && !/^[A-Za-z0-9_-]{16,64}$/.test(token)) notFound();
  const db = createAdminClient();
  const { data: inv } = await db.from("v_sales_invoices").select("ref_no, customer_name, invoice_date, due_date, currency, total, balance_due, effective_status, status, public_token").eq("public_token", token).single();
  if (!inv || inv.status === "draft" || inv.status === "cancelled") notFound();
  const { data: c } = await db.from("company_settings").select("legal_name, trading_name, registration_number, bank_name, bank_account_name, bank_account_number, bank_swift, payment_qr_path, email, phone").eq("id", 1).single();
  let qr: string | null = null;
  if (c?.payment_qr_path) {
    const { data } = await db.storage.from("company").createSignedUrl(c.payment_qr_path, 600);
    qr = data?.signedUrl ?? null;
  }
  const paid = num(inv.balance_due) <= 0;
  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 py-10">
      <p className="text-xs font-semibold tracking-[0.14em] text-gold">{(c?.trading_name || c?.legal_name || "DK Healing").toUpperCase()}</p>
      <h1 className="mt-2 text-xl font-semibold">Invoice {inv.ref_no}</h1>
      <p className="text-sm text-muted">{inv.customer_name} · {formatDate(inv.invoice_date)}{inv.due_date ? ` · Due ${formatDate(inv.due_date)}` : ""}</p>
      <div className="mt-6 rounded-2xl border border-border bg-surface p-5">
        <p className="text-sm text-muted">{paid ? "Paid in full — thank you" : "Amount due"}</p>
        <p className="mt-1 text-3xl font-semibold tabular">{formatMoney(paid ? inv.total : inv.balance_due, inv.currency!)}</p>
        {!paid && inv.effective_status === "overdue" && <p className="mt-1 text-xs text-danger">Overdue</p>}
        <a href={`/api/public/invoice/${inv.public_token}`} className="mt-4 inline-block text-sm font-medium text-gold underline">Download invoice (PDF)</a>
      </div>
      {!paid && (
        <div className="mt-4 space-y-3 rounded-2xl border border-border bg-surface p-5 text-sm">
          <p className="font-medium">Pay by bank transfer / DuitNow</p>
          {c?.bank_name && <p>{c.bank_name}<br />{c.bank_account_name}<br /><span className="font-mono">{c.bank_account_number}</span>{c.bank_swift ? <><br />SWIFT {c.bank_swift}</> : null}</p>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr && <img src={qr} alt="Payment QR" className="mx-auto w-56 rounded-lg border border-border" />}
          <p className="text-xs text-muted">Please use <b>{inv.ref_no}</b> as the payment reference. Your payment is confirmed once our team records it.</p>
        </div>
      )}
      <p className="mt-6 text-center text-xs text-muted">{c?.email}{c?.phone ? ` · ${c.phone}` : ""}</p>
    </main>
  );
}
