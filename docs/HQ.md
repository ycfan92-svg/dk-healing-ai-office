# DK AI Headquarters — Phase 1 (Core AI Enterprise)

Built on top of the existing finance office; nothing was rebuilt or removed. Migration `20261215000009_hq_core.sql` (live upgrade file: `supabase/deploy/upgrade_hq_phase1.sql`).

## What runs for real
- **Divisions**: `business_divisions` (Dan School / Meditate / Service / Merchandise). Revenue = existing income records mapped via `business_units.division_id`; expenses = approved expenses with optional `expenses.division_id`. `division_performance()` is security-invoker, so RLS on finance tables still applies.
- **33 AI employees** (`ai_agents`), departments, tool registry (`hq_tools`, levels 1–4). `hq_agent_can()` is checked server-side before an agent's automation may create tasks.
- **Tasks** (`hq_tasks`, `hq_task_events`): one shared task system for NOVA, automations and people; dedupe key for automation findings; auto-close when a condition disappears (`auto_closed`, excluded from KPIs); reopen counting.
- **Approvals** (`hq_approval_requests`): only the owner decides; rejected → task `blocked`, and a task with `requires_approval` cannot be `in_progress`/`completed` without an approved request (DB trigger).
- **Knowledge base**: versions on every content change; only the owner approves; edits return to draft.
- **Automation engine**: 14 Tier-0 SQL rules enabled; ~65 library templates `not_enabled` (handler missing or integration required, enforced by trigger). `hq_run_automation()` has dry-run, exponential-backoff retries and escalation to BYTE + owner notification. Scheduler: Supabase `pg_cron` every 15 min → `hq_run_due_automations()` (free, runs with the website closed).
- **NOVA** (`/hq` box): rule-based intent parser (`src/lib/hq/nova.ts`) answering from real data or creating routed tasks. No paid AI.
- **AI cost**: `hq_ai_settings` kill switch is off and cannot be turned on without `ANTHROPIC_API_KEY`. Budgets/model tiers stored for later phases. Integrations other than the finance core show Not Connected.

## Permissions
Capabilities `hq.view` (owner, finance_admin) and `hq.manage` (owner). Employees, accountants and customer service cannot read any HQ table (RLS). Feature flags in `feature_flags` (`hq`, `hq.scheduler` toggleable; others "not built").

## Tests
`tests/db/hq.test.ts` (RLS, approval rejection, dedupe, failure retry/escalation, standby no-AI, Not Connected, knowledge versioning, no-delete) and `tests/unit/nova.test.ts`.

## Next phases
P2 virtual office (`/hq/office` placeholder) · P3 WhatsApp, meetings, AI runtime · P4 revenue integrations · P5 mobile & optimisation.
