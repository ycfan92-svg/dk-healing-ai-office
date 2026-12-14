-- =====================================================================
-- DK Healing AI Office — 0004 Row Level Security & workflow guards
-- Every table has RLS enabled. Service-role access is used only in
-- server-side code paths that perform their own permission checks.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Workflow guards: statuses only change through the workflow functions
-- ---------------------------------------------------------------------
create or replace function public.claims_status_guard() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and new.status is distinct from old.status
     and coalesce(current_setting('app.workflow', true), '') <> 'on' then
    raise exception 'Claim status can only be changed through the approval workflow';
  end if;
  if auth.uid() is not null and coalesce(current_setting('app.workflow', true), '') <> 'on'
     and (new.total_amount, new.approved_by, new.approved_at, new.claimant_id, new.reimbursed_at, new.payment_reference)
         is distinct from (old.total_amount, old.approved_by, old.approved_at, old.claimant_id, old.reimbursed_at, old.payment_reference)
     and not (new.total_amount is distinct from old.total_amount and coalesce(current_setting('app.recalc', true), '') = 'on') then
    raise exception 'Approval and payment fields can only be changed through the workflow';
  end if;
  if auth.uid() is not null and coalesce(current_setting('app.workflow', true), '') <> 'on'
     and old.status not in ('draft', 'returned_for_amendment', 'missing_documents') and not public.is_finance()
     and (new.remarks, new.bank_name, new.bank_account_name, new.bank_account_number) is distinct from (old.remarks, old.bank_name, old.bank_account_name, old.bank_account_number) then
    raise exception 'Claim can only be edited while Draft or Returned';
  end if;
  return new;
end $$;
create trigger claims_status_guard before update on public.claims
  for each row execute function public.claims_status_guard();

-- Wrap workflow functions so they flag the guarded section
do $$
begin
  -- claim_transition / claim_set_expenses / recalc_claim / mark_submission_sent / accountant_review set app.workflow
  null;
end $$;

create or replace function public.recalc_claim(p_claim uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_claim is null then return; end if;
  perform set_config('app.recalc', 'on', true);
  update public.claims c set
    total_amount = coalesce((select sum(amount_myr) from public.expenses e where e.claim_id = c.id and e.status <> 'void'), 0),
    item_count = (select count(*) from public.expenses e where e.claim_id = c.id and e.status <> 'void'),
    period_start = (select min(transaction_date) from public.expenses e where e.claim_id = c.id and e.status <> 'void'),
    period_end = (select max(transaction_date) from public.expenses e where e.claim_id = c.id and e.status <> 'void')
  where c.id = p_claim;
  perform set_config('app.recalc', 'off', true);
end $$;

-- Expense guard: only Finance can approve / reject, and non-finance users may only keep draft / pending records
create or replace function public.expenses_role_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_finance() or coalesce(current_setting('app.workflow', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'pending_approval') then
      new.status := case when new.funding_source = 'personal' then 'draft' else 'pending_approval' end;
    end if;
    if new.created_by <> auth.uid() then raise exception 'Not authorised'; end if;
    if new.funding_source = 'personal' and new.paid_by is distinct from auth.uid() then
      raise exception 'You can only record personal payments made by yourself';
    end if;
    new.accounting_status := 'not_sent';
    new.accounting_code := null;
    return new;
  end if;
  -- UPDATE by a non-finance user
  if new.status is distinct from old.status and not (
       (old.status in ('draft', 'pending_approval', 'rejected') and new.status in ('draft', 'pending_approval', 'void'))) then
    raise exception 'You cannot change the status of this expense';
  end if;
  if (new.accounting_status, new.accounting_code, new.accountant_remarks, new.approved_by, new.booked_at)
     is distinct from (old.accounting_status, old.accounting_code, old.accountant_remarks, old.approved_by, old.booked_at)
     and coalesce(current_setting('app.workflow', true), '') <> 'on' then
    raise exception 'Accounting fields can only be changed by Finance or the Accountant';
  end if;
  if new.claim_id is distinct from old.claim_id and coalesce(current_setting('app.workflow', true), '') <> 'on' then
    raise exception 'Use the claim form to add or remove expenses';
  end if;
  return new;
end $$;
create trigger expenses_role_guard before insert or update on public.expenses
  for each row execute function public.expenses_role_guard();

-- Re-create workflow functions with the workflow flag set
create or replace function public.claim_set_expenses_wf(p_claim uuid, p_expense_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.workflow', 'on', true);
  perform public.claim_set_expenses(p_claim, p_expense_ids);
  perform set_config('app.workflow', 'off', true);
end $$;

create or replace function public.claim_transition_wf(
  p_claim uuid, p_to public.claim_status, p_note text default null,
  p_payment_reference text default null, p_reimbursed_at date default null, p_payment_account uuid default null)
returns public.claims language plpgsql security definer set search_path = public as $$
declare c public.claims;
begin
  perform set_config('app.workflow', 'on', true);
  c := public.claim_transition(p_claim, p_to, p_note, p_payment_reference, p_reimbursed_at, p_payment_account);
  perform set_config('app.workflow', 'off', true);
  return c;
end $$;

create or replace function public.mark_submission_sent_wf(p_submission uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.workflow', 'on', true);
  perform public.mark_submission_sent(p_submission);
  perform set_config('app.workflow', 'off', true);
end $$;

create or replace function public.accountant_review_wf(
  p_entity_type text, p_entity_id uuid, p_accounting_status public.accounting_status,
  p_accounting_code text default null, p_remarks text default null, p_category_id uuid default null, p_advance_treatment text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.workflow', 'on', true);
  perform public.accountant_review(p_entity_type, p_entity_id, p_accounting_status, p_accounting_code, p_remarks, p_category_id, p_advance_treatment);
  perform set_config('app.workflow', 'off', true);
end $$;

-- Expense approval by Finance (for expenses not handled through a claim)
create or replace function public.expense_decide(p_expense uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare e public.expenses;
begin
  if not public.is_finance() then raise exception 'Only Owner or Finance can approve expenses'; end if;
  select * into e from public.expenses where id = p_expense for update;
  if e.status not in ('pending_approval', 'draft', 'rejected') then raise exception 'Expense is %', e.status; end if;
  if e.claim_id is not null and exists (select 1 from public.claims c where c.id = e.claim_id and c.status not in ('rejected', 'cancelled')) then
    raise exception 'This expense is part of claim — approve the claim instead';
  end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason'; end if;
  perform set_config('app.workflow', 'on', true);
  update public.expenses set status = case when p_approve then 'approved'::public.expense_status else 'rejected'::public.expense_status end,
    approved_by = case when p_approve then auth.uid() end, approved_at = case when p_approve then now() end,
    rejection_reason = case when p_approve then null else p_reason end
  where id = p_expense;
  perform set_config('app.workflow', 'off', true);
end $$;

create or replace function public.void_expense(p_expense uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare e public.expenses;
begin
  select * into e from public.expenses where id = p_expense for update;
  if not found then raise exception 'Expense not found'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason'; end if;
  if not (public.is_finance() or (e.created_by = auth.uid() and e.status in ('draft', 'pending_approval', 'rejected')
          and (e.claim_id is null or exists (select 1 from public.claims c where c.id = e.claim_id and c.status in ('draft', 'rejected', 'cancelled', 'returned_for_amendment'))))) then
    raise exception 'Not authorised to void this expense';
  end if;
  perform set_config('app.workflow', 'on', true);
  update public.expenses set status = 'void', void_reason = p_reason where id = p_expense;
  perform set_config('app.workflow', 'off', true);
end $$;

create or replace function public.accountant_update_submission(p_submission uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.accountant_submissions;
begin
  select * into s from public.accountant_submissions where id = p_submission for update;
  if not (public.is_finance() or (public.has_role('accountant') and auth.uid() = any(s.recipient_ids))) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('acknowledged', 'in_progress', 'completed') or s.status in ('draft', 'cancelled') then
    raise exception 'Invalid status change';
  end if;
  update public.accountant_submissions set status = p_status,
    acknowledged_at = coalesce(acknowledged_at, now()),
    completed_at = case when p_status = 'completed' then now() else completed_at end
  where id = p_submission;
  perform public.notify_users(public.finance_user_ids(), 'accountant.submission_status',
    s.ref_no || ': ' || replace(p_status, '_', ' '), s.title, '/accountant/submissions/' || s.id, 'submission', s.id);
  perform public.log_action('accountant.submission_status', 'accountant_submission', p_submission::text, p_status);
end $$;

-- Lock down direct execution of inner workflow functions; expose only the *_wf wrappers
revoke execute on function public.claim_transition(uuid, public.claim_status, text, text, date, uuid) from public, anon, authenticated;
revoke execute on function public.claim_set_expenses(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.mark_submission_sent(uuid) from public, anon, authenticated;
revoke execute on function public.accountant_review(text, uuid, public.accounting_status, text, text, uuid, text) from public, anon, authenticated;
revoke execute on function public.notify_users(uuid[], text, text, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.recalc_claim(uuid) from public, anon, authenticated;
revoke execute on function public.recalc_sales_invoice(uuid) from public, anon, authenticated;
revoke execute on function public.next_ref(text, date) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_finance() or public.has_role('accountant'));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_role('owner')) with check (id = auth.uid() or public.has_role('owner'));

-- company settings & reference data: readable by all active users, writable by Finance
create policy company_settings_select on public.company_settings for select to authenticated using (public.is_active_user());
create policy company_settings_update on public.company_settings for update to authenticated using (public.is_finance()) with check (public.is_finance());

do $$
declare t text;
begin
  foreach t in array array['currencies', 'exchange_rates', 'expense_categories', 'business_units', 'chart_of_accounts', 'tax_codes'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_active_user())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_finance())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_finance()) with check (public.is_finance())', t || '_update', t);
  end loop;
end $$;

-- money accounts & bank transactions
create policy financial_accounts_select on public.financial_accounts for select to authenticated
  using (public.is_finance() or (public.has_role('accountant') and (select accountant_full_access from public.company_settings where id = 1)));
create policy financial_accounts_write on public.financial_accounts for insert to authenticated with check (public.is_finance());
create policy financial_accounts_update on public.financial_accounts for update to authenticated using (public.is_finance()) with check (public.is_finance());

create policy bank_transactions_select on public.bank_transactions for select to authenticated
  using (public.is_finance() or public.accountant_can_access('bank_transaction', id));
create policy bank_transactions_insert on public.bank_transactions for insert to authenticated with check (public.is_finance());
create policy bank_transactions_update on public.bank_transactions for update to authenticated using (public.is_finance()) with check (public.is_finance());

-- expenses
create policy expenses_select on public.expenses for select to authenticated
  using (public.is_finance() or created_by = auth.uid() or paid_by = auth.uid() or public.accountant_can_access('expense', id));
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.has_role('owner', 'finance_admin', 'employee') and created_by = auth.uid());
create policy expenses_update on public.expenses for update to authenticated
  using (public.is_finance() or (created_by = auth.uid() and status in ('draft', 'pending_approval', 'rejected')))
  with check (public.is_finance() or created_by = auth.uid());

-- receipt scans
create policy receipt_scans_select on public.receipt_scans for select to authenticated using (created_by = auth.uid() or public.is_finance());
create policy receipt_scans_insert on public.receipt_scans for insert to authenticated
  with check (created_by = auth.uid() and public.has_role('owner', 'finance_admin', 'employee'));
create policy receipt_scans_update on public.receipt_scans for update to authenticated
  using (created_by = auth.uid() or public.is_finance()) with check (created_by = auth.uid() or public.is_finance());

-- attachments: visible when the parent record is visible (subqueries run under the caller's RLS)
create policy attachments_select on public.attachments for select to authenticated using (
  public.is_finance()
  or uploaded_by = auth.uid()
  or (entity_type = 'expense' and exists (select 1 from public.expenses x where x.id = entity_id))
  or (entity_type = 'claim' and exists (select 1 from public.claims x where x.id = entity_id))
  or (entity_type = 'sales_invoice' and exists (select 1 from public.sales_invoices x where x.id = entity_id))
  or (entity_type = 'supplier_invoice' and exists (select 1 from public.supplier_invoices x where x.id = entity_id))
  or (entity_type = 'income' and exists (select 1 from public.income_records x where x.id = entity_id))
  or (entity_type = 'bank_transaction' and exists (select 1 from public.bank_transactions x where x.id = entity_id))
);
create policy attachments_insert on public.attachments for insert to authenticated
  with check (uploaded_by = auth.uid() and public.has_role('owner', 'finance_admin', 'employee', 'accountant'));
create policy attachments_update on public.attachments for update to authenticated
  using (public.is_finance() or uploaded_by = auth.uid()) with check (public.is_finance() or uploaded_by = auth.uid());

-- claims
create policy claims_select on public.claims for select to authenticated
  using (public.is_finance() or claimant_id = auth.uid() or created_by = auth.uid() or public.accountant_can_access('claim', id));
create policy claims_insert on public.claims for insert to authenticated
  with check (public.has_role('owner', 'finance_admin', 'employee') and created_by = auth.uid() and (claimant_id = auth.uid() or public.is_finance()));
create policy claims_update on public.claims for update to authenticated
  using (public.is_finance() or ((claimant_id = auth.uid() or created_by = auth.uid()) and status in ('draft', 'returned_for_amendment', 'missing_documents')))
  with check (public.is_finance() or claimant_id = auth.uid() or created_by = auth.uid());

create policy claim_history_select on public.claim_status_history for select to authenticated
  using (exists (select 1 from public.claims c where c.id = claim_id));

-- customers (sensitive): Owner, Finance, Customer Service only — NOT accountants by default
create policy customers_select on public.customers for select to authenticated using (public.has_role('owner', 'finance_admin', 'customer_service'));
create policy customers_insert on public.customers for insert to authenticated with check (public.has_role('owner', 'finance_admin', 'customer_service'));
create policy customers_update on public.customers for update to authenticated
  using (public.has_role('owner', 'finance_admin', 'customer_service')) with check (public.has_role('owner', 'finance_admin', 'customer_service'));

-- sales invoices
create policy sales_invoices_select on public.sales_invoices for select to authenticated
  using (public.has_role('owner', 'finance_admin', 'customer_service') or public.accountant_can_access('sales_invoice', id));
create policy sales_invoices_insert on public.sales_invoices for insert to authenticated with check (public.is_finance());
create policy sales_invoices_update on public.sales_invoices for update to authenticated using (public.is_finance()) with check (public.is_finance());

create policy sales_invoice_items_select on public.sales_invoice_items for select to authenticated
  using (exists (select 1 from public.sales_invoices s where s.id = invoice_id));
create policy sales_invoice_items_insert on public.sales_invoice_items for insert to authenticated with check (public.is_finance());
create policy sales_invoice_items_update on public.sales_invoice_items for update to authenticated using (public.is_finance()) with check (public.is_finance());
create policy sales_invoice_items_delete on public.sales_invoice_items for delete to authenticated using (public.is_finance());

create policy invoice_payments_select on public.invoice_payments for select to authenticated
  using (exists (select 1 from public.sales_invoices s where s.id = invoice_id));
create policy invoice_payments_insert on public.invoice_payments for insert to authenticated with check (public.is_finance());
create policy invoice_payments_update on public.invoice_payments for update to authenticated using (public.is_finance()) with check (public.is_finance());

-- supplier invoices
create policy supplier_invoices_select on public.supplier_invoices for select to authenticated
  using (public.is_finance() or public.accountant_can_access('supplier_invoice', id));
create policy supplier_invoices_insert on public.supplier_invoices for insert to authenticated with check (public.is_finance());
create policy supplier_invoices_update on public.supplier_invoices for update to authenticated using (public.is_finance()) with check (public.is_finance());

create policy supplier_payments_select on public.supplier_payments for select to authenticated
  using (exists (select 1 from public.supplier_invoices s where s.id = supplier_invoice_id));
create policy supplier_payments_insert on public.supplier_payments for insert to authenticated with check (public.is_finance());
create policy supplier_payments_update on public.supplier_payments for update to authenticated using (public.is_finance()) with check (public.is_finance());

-- revenue
create policy income_select on public.income_records for select to authenticated
  using (public.is_finance() or public.accountant_can_access('income', id));
create policy income_insert on public.income_records for insert to authenticated with check (public.is_finance());
create policy income_update on public.income_records for update to authenticated using (public.is_finance()) with check (public.is_finance());

-- accountant submissions
create policy submissions_select on public.accountant_submissions for select to authenticated
  using (public.is_finance() or (public.has_role('accountant') and auth.uid() = any(recipient_ids) and status <> 'draft'));
create policy submissions_insert on public.accountant_submissions for insert to authenticated with check (public.is_finance());
create policy submissions_update on public.accountant_submissions for update to authenticated using (public.is_finance()) with check (public.is_finance());

create policy submission_items_select on public.accountant_submission_items for select to authenticated
  using (exists (select 1 from public.accountant_submissions s where s.id = submission_id));
create policy submission_items_insert on public.accountant_submission_items for insert to authenticated
  with check (public.is_finance() and exists (select 1 from public.accountant_submissions s where s.id = submission_id and s.status = 'draft'));
create policy submission_items_delete on public.accountant_submission_items for delete to authenticated
  using (public.is_finance() and exists (select 1 from public.accountant_submissions s where s.id = submission_id and s.status = 'draft'));

create policy secure_links_select on public.secure_links for select to authenticated using (public.is_finance());
create policy secure_links_insert on public.secure_links for insert to authenticated with check (public.is_finance());
create policy secure_links_update on public.secure_links for update to authenticated using (public.is_finance()) with check (public.is_finance());

create policy email_logs_select on public.email_logs for select to authenticated using (public.is_finance());
create policy email_logs_insert on public.email_logs for insert to authenticated with check (public.is_active_user());

create policy accountant_requests_select on public.accountant_requests for select to authenticated
  using (public.is_finance() or requested_by = auth.uid() or public.has_role('accountant'));
create policy accountant_requests_insert on public.accountant_requests for insert to authenticated
  with check (requested_by = auth.uid() and public.has_role('owner', 'finance_admin', 'accountant'));
create policy accountant_requests_update on public.accountant_requests for update to authenticated
  using (public.is_finance() or requested_by = auth.uid()) with check (public.is_finance() or requested_by = auth.uid());

-- notifications
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- audit log: Owner only, read-only
create policy audit_logs_select on public.audit_logs for select to authenticated using (public.has_role('owner'));

-- document_sequences: no policies => no direct access (used via SECURITY DEFINER next_ref)

-- Anonymous users get nothing
revoke all on all tables in schema public from anon;
