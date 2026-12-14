# Architecture

## Overview

```
Browser (React 19, Tailwind, i18n en/zh)
   │  Server Components / Server Actions / Route Handlers (Next.js 16, src/proxy.ts refreshes session)
   ▼
Supabase
   ├─ Postgres: tables + RLS + triggers + SECURITY DEFINER workflow functions (*_wf)
   ├─ Auth: invite-only, email/password, TOTP MFA, role in app_metadata → profiles.role
   └─ Storage (private): receipts, documents, exports, company
External (server-only keys): Anthropic Claude (receipt OCR), Resend (email)
```

Almost every read/write goes through the **user's own Supabase session**, so Postgres RLS is the
real permission boundary. The secret key (`src/lib/supabase/admin.ts`, `server-only`) is used only for:
inviting users, generating the accountant package, secure-link downloads, and public invoice/payment pages.

## Code layout

| Path | Contents |
|---|---|
| `supabase/migrations/` | 0001 core (profiles, roles, audit, sequences, master data) · 0002 finance (accounts, bank, expenses, claims, invoices, income, payments) · 0003 accountant & notifications · 0004 RLS · 0005 storage · 0006 role sync · 0007 income → bank |
| `src/lib/permissions.ts` | Role → permission matrix used by UI & server checks (mirrors RLS) |
| `src/lib/ocr.ts`, `scan.ts` | Claude structured-output OCR; per-field confidence; uncertain fields flagged |
| `src/lib/exports/` | Excel builders, 11 report definitions, monthly package & ZIP, secure links |
| `src/lib/pdf/` | Invoice, receipt and claim-form PDFs (Noto Sans SC for Chinese) |
| `src/app/(app)/*` | Pages + `actions.ts` server actions per module |
| `src/app/api/*` | Files (signed upload/download), scan, exports, PDFs, accountant downloads, public invoice/logo |
| `src/app/d/[token]` | Public secure-link download for accountants |
| `src/app/pay/[token]` | Public invoice payment page |

## Roles

owner, finance_admin, accountant, employee, customer_service, plus an `is_director` flag (director's personal spending is tracked as founder advances).
Employees see only their own expenses/claims. Customer Service cannot see profit, cost, bank or founder data.
Accountants see only records included in a package that was **sent** to them, with customer contact details redacted.
Only the owner can read the audit log. Role changes are made by owner/admin via the Users page (app_metadata), never by the user.

## Accounting rules (enforced in the database)

- **No hard delete.** `prevent_delete` triggers on financial tables. Corrections use void (with reason), reversal or a new correction record. Every insert/update is written to `audit_logs` with before/after values.
- **Expense counted once.** P&L expense = approved expenses. A claim only settles who is owed money; reimbursing a claim posts a bank outflow but no second expense.
- **Transfers.** `create_transfer` posts two bank lines flagged `is_transfer`; they are excluded from income/expense and cash-flow totals.
- **Revenue (cash basis).** A sales-invoice payment creates one `income_records` row and one bank inflow; voiding the payment reverses both. Manual income posts a bank inflow net of gateway fees.
- **Booked records are locked.** Once the accountant marks a record `booked`, its financial fields cannot be edited; changes require void + correction record. The Month Closing page is a live checklist (pending approvals, missing receipts, FX, unmatched bank lines, unsent items).
- **e-Invoice.** `einvoice_status = 'validated'` cannot be set by users; ordinary PDF invoices are labelled as not LHDN-validated.
- **Supplier invoices.** Duplicate (supplier + invoice number) is rejected.
- **Money.** Stored as `numeric(14,2)` in original currency plus MYR amount at the recorded exchange rate.

## AI safety

- The AI only **suggests** field values from a receipt image. It never creates, approves, edits, voids, sends or pays anything; a human confirms every scanned value, and fields with low confidence or missing data are flagged.
- The AI Assistant (Phase 2) is a placeholder; it will be read-only with explicit confirmation for any action.
- Sending to the accountant requires an explicit confirmation checkbox by a finance user.

## Security

- API keys only in server env vars (no `NEXT_PUBLIC_` prefix).
- Storage buckets are private; downloads use short-lived signed URLs after an RLS check.
- Secure links store only the SHA-256 hash of a random token, expire, have a max download count, can be revoked, and every download is audited.
- Uploads are checked against a file-type allowlist and size limit; company logo uploads also check magic bytes.
- Public sign-up disabled; MFA (TOTP) available; deactivated users are banned at the Auth level.

## Phase 2 / 3 extension points

Sidebar items for AI Assistant, Documents, Orders, Products, Membership, Referrals and Integrations exist as
"coming soon" pages. New modules follow the same pattern: migration (table + RLS + audit trigger) → `validation.ts`
schema → `actions.ts` server actions → page. `business_units` and `chart_of_accounts` are already in place for
the game top-up and booking site revenue streams.
