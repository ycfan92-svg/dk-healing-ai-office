import "server-only";
import { Document, Image, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { Database } from "@/lib/database.types";
import { CompanyHeader, d, money, registerFonts, s, type Company } from "./common";

type Inv = Database["public"]["Tables"]["sales_invoices"]["Row"];
type Item = Database["public"]["Tables"]["sales_invoice_items"]["Row"];
type Pay = Database["public"]["Tables"]["invoice_payments"]["Row"];
type Img = { data: Buffer; format: "png" | "jpg" } | null;

const FOOTER = "This is a computer-generated document. No signature is required.";

function InvoiceDoc({ company, inv, items, logo, qr, payments }: { company: Company; inv: Inv; items: Item[]; logo: Img; qr: Img; payments: Pay[] }) {
  const balance = Number(inv.total) - Number(inv.amount_paid) + Number(inv.amount_refunded);
  const cancelled = inv.status === "cancelled";
  return (
    <Document title={inv.ref_no ?? "Invoice"} author={company.legal_name} creator="DK Healing AI Office">
      <Page size="A4" style={s.page}>
        {cancelled && <Text style={{ position: "absolute", top: 320, left: 140, fontSize: 64, color: "#b3412f", opacity: 0.15, transform: "rotate(-30deg)" }}>CANCELLED</Text>}
        <CompanyHeader company={company} logo={logo} title="INVOICE" ref={inv.ref_no ?? ""} extra={
          <View style={{ marginTop: 8, alignItems: "flex-end" }}>
            <Text>Invoice date: {d(inv.invoice_date)}</Text>
            <Text>Due date: {d(inv.due_date)}</Text>
            <Text>Currency: {inv.currency}</Text>
          </View>
        } />
        <View style={s.hr} />
        <View style={s.between}>
          <View style={{ maxWidth: 280 }}>
            <Text style={[s.small, s.muted]}>BILL TO</Text>
            <Text style={{ fontWeight: 700, fontSize: 10 }}>{inv.customer_name}</Text>
            {inv.billing_address && <Text>{inv.billing_address}</Text>}
            {inv.customer_email && <Text style={s.muted}>{inv.customer_email}</Text>}
            {inv.customer_phone && <Text style={s.muted}>{inv.customer_phone}</Text>}
            {inv.customer_tin && <Text style={s.muted}>TIN {inv.customer_tin}</Text>}
          </View>
          <View style={[s.box, { minWidth: 160, alignItems: "flex-end" }]}>
            <Text style={[s.small, s.muted]}>{balance > 0.004 ? "AMOUNT DUE" : "STATUS"}</Text>
            <Text style={{ fontSize: 14, fontWeight: 700 }}>{balance > 0.004 ? money(balance, inv.currency) : inv.status.toUpperCase().replace("_", " ")}</Text>
          </View>
        </View>

        <View style={{ marginTop: 18 }}>
          <View style={s.row}>
            <Text style={[s.th, { flex: 5 }]}>Description</Text>
            <Text style={[s.th, s.right, { flex: 1 }]}>Qty</Text>
            <Text style={[s.th, s.right, { flex: 1.6 }]}>Unit price</Text>
            <Text style={[s.th, s.right, { flex: 1.4 }]}>Discount</Text>
            <Text style={[s.th, s.right, { flex: 1.3 }]}>Tax</Text>
            <Text style={[s.th, s.right, { flex: 1.8 }]}>Amount</Text>
          </View>
          {items.map((it) => (
            <View key={it.id} style={s.row} wrap={false}>
              <Text style={[s.td, { flex: 5, paddingRight: 6 }]}>{it.description}</Text>
              <Text style={[s.td, s.right, { flex: 1 }]}>{Number(it.quantity)}</Text>
              <Text style={[s.td, s.right, { flex: 1.6 }]}>{money(it.unit_price, "").trim()}</Text>
              <Text style={[s.td, s.right, { flex: 1.4 }]}>{Number(it.discount) ? money(it.discount, "").trim() : "—"}</Text>
              <Text style={[s.td, s.right, { flex: 1.3 }]}>{Number(it.tax_rate) ? `${Number(it.tax_rate)}%` : "—"}</Text>
              <Text style={[s.td, s.right, { flex: 1.8 }]}>{money(it.line_total, "").trim()}</Text>
            </View>
          ))}
        </View>

        <View style={{ marginTop: 10, alignSelf: "flex-end", width: 220 }}>
          {[["Subtotal", inv.subtotal], ["Discount", -Number(inv.discount_total)], ["Tax", inv.tax_total]].map(([l, v]) => (
            <View key={String(l)} style={[s.between, { paddingVertical: 2 }]}><Text style={s.muted}>{String(l)}</Text><Text>{money(v as number, inv.currency)}</Text></View>
          ))}
          <View style={[s.between, { borderTopWidth: 0.8, borderTopColor: "#1f1f1f", paddingTop: 4, marginTop: 2 }]}><Text style={{ fontWeight: 700 }}>Total</Text><Text style={{ fontWeight: 700 }}>{money(inv.total, inv.currency)}</Text></View>
          {Number(inv.amount_paid) > 0 && <View style={[s.between, { paddingVertical: 2 }]}><Text style={s.muted}>Paid</Text><Text>-{money(Number(inv.amount_paid) - Number(inv.amount_refunded), inv.currency)}</Text></View>}
          {Number(inv.amount_paid) > 0 && <View style={[s.between, { paddingVertical: 2 }]}><Text style={{ fontWeight: 700 }}>Balance due</Text><Text style={{ fontWeight: 700 }}>{money(balance, inv.currency)}</Text></View>}
          {inv.currency !== "MYR" && <Text style={[s.small, s.muted, s.right, { marginTop: 4 }]}>≈ {money(inv.total_myr)} @ {Number(inv.exchange_rate)}</Text>}
        </View>

        <View style={[s.row, { marginTop: 24, gap: 16 }]} wrap={false}>
          <View style={{ flex: 1 }}>
            <Text style={[s.small, s.muted]}>PAYMENT DETAILS</Text>
            {company.bank_name && <Text>{company.bank_name}</Text>}
            {company.bank_account_name && <Text>Account name: {company.bank_account_name}</Text>}
            {company.bank_account_number && <Text>Account no.: {company.bank_account_number}</Text>}
            {company.bank_swift && <Text>SWIFT: {company.bank_swift}</Text>}
            <Text style={{ marginTop: 4 }}>Reference: {inv.ref_no}</Text>
            {(inv.payment_terms || company.invoice_payment_terms) && <Text style={[s.muted, { marginTop: 6 }]}>{inv.payment_terms || company.invoice_payment_terms}</Text>}
            {inv.payment_method && <Text style={s.muted}>Payment method: {inv.payment_method}</Text>}
            {(inv.notes || company.invoice_notes) && <Text style={[s.muted, { marginTop: 6 }]}>{inv.notes || company.invoice_notes}</Text>}
          </View>
          {qr && (
            <View style={{ alignItems: "center" }}>
              <Image src={qr} style={{ width: 96, height: 96 }} />
              <Text style={[s.small, s.muted]}>Scan to pay</Text>
            </View>
          )}
        </View>
        {payments.length > 0 && (
          <View style={{ marginTop: 16 }} wrap={false}>
            <Text style={[s.small, s.muted]}>PAYMENTS RECEIVED</Text>
            {payments.map((p) => <Text key={p.id}>{d(p.payment_date)} · {p.receipt_no} · {p.kind === "refund" ? "Refund " : ""}{money(p.amount, inv.currency)}{p.reference ? ` · Ref ${p.reference}` : ""}</Text>)}
          </View>
        )}
        <Text style={s.footer} fixed>{company.invoice_footer || FOOTER}{"\n"}This invoice is not an LHDN-validated e-Invoice unless a MyInvois UUID is shown.{inv.einvoice_status === "valid" && inv.einvoice_uuid ? ` e-Invoice UUID: ${inv.einvoice_uuid}` : ""}</Text>
        <Text style={[s.footer, { bottom: 12 }]} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} fixed />
      </Page>
    </Document>
  );
}

export async function renderInvoicePdf(args: { company: Company; inv: Inv; items: Item[]; logo: Img; qr: Img; payments: Pay[] }) {
  registerFonts();
  return renderToBuffer(<InvoiceDoc {...args} />);
}

function ReceiptDoc({ company, inv, pay, logo }: { company: Company; inv: Inv; pay: Pay; logo: Img }) {
  return (
    <Document title={pay.receipt_no ?? "Receipt"}>
      <Page size="A5" style={s.page}>
        <CompanyHeader company={company} logo={logo} title={pay.kind === "refund" ? "REFUND NOTE" : "OFFICIAL RECEIPT"} ref={pay.receipt_no ?? ""} extra={<Text style={{ marginTop: 6 }}>Date: {d(pay.payment_date)}</Text>} />
        <View style={s.hr} />
        <Text style={[s.small, s.muted]}>{pay.kind === "refund" ? "REFUNDED TO" : "RECEIVED FROM"}</Text>
        <Text style={{ fontWeight: 700, fontSize: 11 }}>{inv.customer_name}</Text>
        <View style={[s.box, { marginTop: 14 }]}>
          <View style={s.between}><Text>Amount</Text><Text style={{ fontWeight: 700, fontSize: 13 }}>{money(pay.amount, inv.currency)}</Text></View>
          <View style={s.between}><Text style={s.muted}>For invoice</Text><Text>{inv.ref_no}</Text></View>
          {pay.method && <View style={s.between}><Text style={s.muted}>Method</Text><Text>{pay.method}</Text></View>}
          {pay.reference && <View style={s.between}><Text style={s.muted}>Reference</Text><Text>{pay.reference}</Text></View>}
          <View style={s.between}><Text style={s.muted}>Invoice balance after this payment</Text><Text>{money(Number(inv.total) - Number(inv.amount_paid) + Number(inv.amount_refunded), inv.currency)}</Text></View>
        </View>
        <Text style={s.footer} fixed>{company.invoice_footer || FOOTER}</Text>
      </Page>
    </Document>
  );
}

export async function renderReceiptPdf(args: { company: Company; inv: Inv; pay: Pay; logo: Img }) {
  registerFonts();
  return renderToBuffer(<ReceiptDoc {...args} />);
}

type Claim = Database["public"]["Tables"]["claims"]["Row"];
type ClaimItem = { ref_no: string | null; transaction_date: string | null; vendor_name: string | null; category_name: string | null; description: string | null; currency: string | null; original_amount: number | null; amount_myr: number | null; receipt_missing: boolean | null };
type Hist = { to_status: string; changed_at: string; note: string | null; name: string | null };

function ClaimDoc({ company, claim, items, history, logo }: { company: Company; claim: Claim; items: ClaimItem[]; history: Hist[]; logo: Img }) {
  return (
    <Document title={claim.ref_no ?? "Claim"}>
      <Page size="A4" style={s.page}>
        <CompanyHeader company={company} logo={logo} title={claim.claim_type === "director_advance" ? "DIRECTOR ADVANCE CLAIM" : "EXPENSE CLAIM FORM"} ref={claim.ref_no ?? ""}
          extra={<Text style={{ marginTop: 6 }}>Status: {claim.status.replace(/_/g, " ").toUpperCase()}</Text>} />
        <View style={s.hr} />
        <View style={[s.row, { gap: 16 }]}>
          <View style={{ flex: 1 }}>
            <Text style={[s.small, s.muted]}>CLAIMANT</Text>
            <Text style={{ fontWeight: 700, fontSize: 10 }}>{claim.claimant_name}</Text>
            <Text>Department: {claim.department ?? "—"}</Text>
            <Text>Claim period: {d(claim.period_start)} – {d(claim.period_end)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.small, s.muted]}>REIMBURSE TO</Text>
            <Text>{claim.bank_name ?? "—"}</Text>
            <Text>{claim.bank_account_name ?? ""}</Text>
            <Text>{claim.bank_account_number ?? ""}</Text>
          </View>
        </View>
        <View style={{ marginTop: 16 }}>
          <View style={s.row}>
            {[["Ref", 1.6], ["Date", 1.3], ["Vendor / Purpose", 4], ["Category", 2], ["Original", 1.7], ["MYR", 1.5]].map(([h, f]) => (
              <Text key={String(h)} style={[s.th, { flex: Number(f) }, ["Original", "MYR"].includes(String(h)) ? s.right : {}]}>{String(h)}</Text>
            ))}
          </View>
          {items.map((i, k) => (
            <View key={k} style={s.row} wrap={false}>
              <Text style={[s.td, { flex: 1.6 }]}>{i.ref_no}{i.receipt_missing ? " *" : ""}</Text>
              <Text style={[s.td, { flex: 1.3 }]}>{d(i.transaction_date)}</Text>
              <Text style={[s.td, { flex: 4, paddingRight: 4 }]}>{i.vendor_name}{i.description ? ` — ${i.description}` : ""}</Text>
              <Text style={[s.td, { flex: 2 }]}>{i.category_name}</Text>
              <Text style={[s.td, s.right, { flex: 1.7 }]}>{money(i.original_amount, i.currency ?? "MYR")}</Text>
              <Text style={[s.td, s.right, { flex: 1.5 }]}>{money(i.amount_myr, "").trim()}</Text>
            </View>
          ))}
          <View style={[s.between, { marginTop: 6 }]}><Text style={{ fontWeight: 700 }}>Total claim amount</Text><Text style={{ fontWeight: 700, fontSize: 11 }}>{money(claim.total_amount)}</Text></View>
          {items.some((i) => i.receipt_missing) && <Text style={[s.small, s.muted]}>* Supporting receipt not yet uploaded</Text>}
        </View>
        <View style={[s.row, { marginTop: 18, gap: 12 }]}>
          {[["Submitted", claim.submitted_at], ["Approved", claim.approved_at], ["Reimbursed", claim.reimbursed_at]].map(([l, v]) => (
            <View key={String(l)} style={[s.box, { flex: 1 }]}><Text style={[s.small, s.muted]}>{String(l).toUpperCase()}</Text><Text>{d(v as string | null)}</Text></View>
          ))}
          <View style={[s.box, { flex: 1.3 }]}><Text style={[s.small, s.muted]}>PAYMENT REF</Text><Text>{claim.payment_reference ?? "—"}</Text></View>
        </View>
        {claim.remarks && <Text style={{ marginTop: 10 }}>Remarks: {claim.remarks}</Text>}
        {claim.claim_type === "director_advance" && <Text style={[s.small, s.muted, { marginTop: 8 }]}>Paid personally by a Founder / Director on behalf of the company. Accounting treatment: {claim.advance_treatment ?? "to be determined by the Accountant based on the company's legal entity."}</Text>}
        <View style={{ marginTop: 14 }}>
          <Text style={[s.small, s.muted]}>APPROVAL TRAIL</Text>
          {history.map((h, k) => <Text key={k}>{d(h.changed_at)} · {h.to_status.replace(/_/g, " ")} · {h.name ?? ""}{h.note ? ` — ${h.note}` : ""}</Text>)}
        </View>
        <Text style={s.footer} fixed>{FOOTER}</Text>
      </Page>
    </Document>
  );
}

export async function renderClaimPdf(args: { company: Company; claim: Claim; items: ClaimItem[]; history: Hist[]; logo: Img }) {
  registerFonts();
  return renderToBuffer(<ClaimDoc {...args} />);
}
