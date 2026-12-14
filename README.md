# DK Healing – AI Office Management System

Internal finance & office system for DK Healing (Malaysia). Phase 1 covers:

- Login, roles & permissions (Owner, Finance Admin, Accountant, Employee, Customer Service, plus a Director flag), optional TOTP MFA
- Dashboard (live data only, no hard-coded figures)
- Expenses with approval workflow, AI Receipt Scanner (Claude vision OCR, uncertain fields flagged for human confirmation)
- Claims (employee & founder reimbursements, approve → pay → close; an expense is counted once even after reimbursement)
- Sales invoices (PDF, payments, official receipts, public payment page), supplier invoices (duplicate detection)
- Revenue (cash basis), Bank & Cash (accounts, transfers excluded from income/expense, CSV import with de-duplication)
- Accountant Portal: monthly package (11-sheet Excel + ZIP with receipts, claim forms, invoices, bank statements, payment proof), secure expiring download links, accountant requests
- Excel exports for every report, month closing, customers, notifications, tasks, users, settings (company, logo, categories, business units, exchange rates), audit log
- English / 简体中文, light / dark, desktop / tablet / mobile (PWA manifest)

Records are never hard-deleted: they are voided, reversed or corrected, and every change is written to the audit log.

## Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Supabase (Postgres + RLS, Auth, Storage) · Anthropic Claude (OCR) · ExcelJS · archiver · @react-pdf/renderer · Resend

## Quick start (local)

```bash
npm install
npx supabase start            # requires Docker; applies supabase/migrations
cp .env.example .env.local    # fill in values printed by `npx supabase status`
node --env-file=.env.local scripts/create-owner.mjs you@example.com "Your Name"
npm run dev                   # http://localhost:3000
```

Optional demo data (local only, every record labelled `[DEMO]`): `npm run seed:demo`.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Develop / build / run production |
| `npm run typecheck` / `lint` | TypeScript & ESLint |
| `npm test` | Unit tests (money, periods, claims, OCR parsing, Excel) |
| `npm run test:db` | Database permission & workflow tests against **local** Supabase |
| `npm run db:types` | Regenerate `src/lib/database.types.ts` |

## Documentation

- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) – 部署指南（免费方案：Supabase Free + Netlify Free）
- [docs/BACKUP.md](docs/BACKUP.md) – 免费每日备份与还原
- [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) – 环境变量说明
- [docs/TEST_PLAN.md](docs/TEST_PLAN.md) – 功能测试方案
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) – architecture, data model, accounting rules, security
