-- =====================================================================
-- DK Healing AI Office — 0003 Accountant portal, submissions,
-- secure links, notifications, reporting views & dashboard function.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Send-to-Accountant submissions
-- ---------------------------------------------------------------------
create table public.accountant_submissions (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  title text not null,
  scope_type text not null check (scope_type in ('month', 'range', 'selection')),
  period_start date,
  period_end date,
  status text not null default 'draft' check (status in ('draft', 'sent', 'acknowledged', 'in_progress', 'completed', 'cancelled')),
  delivery_methods text[] not null default '{portal}',   -- portal, email, secure_link, zip
  recipient_ids uuid[] not null default '{}',            -- accountant users
  recipient_emails text[] not null default '{}',
  message text,
  summary jsonb,                 -- totals captured at send time
  excel_path text,
  zip_path text,
  package_generated_at timestamptz,
  sent_at timestamptz,
  sent_by uuid references public.profiles(id),
  acknowledged_at timestamptz,
  completed_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger accountant_submissions_updated_at before update on public.accountant_submissions
  for each row execute function public.set_updated_at();
create or replace function public.accountant_submissions_ref() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ref_no is null then new.ref_no := public.next_ref('ACC'); end if;
  return new;
end $$;
create trigger accountant_submissions_ref before insert on public.accountant_submissions
  for each row execute function public.accountant_submissions_ref();

create table public.accountant_submission_items (
  submission_id uuid not null references public.accountant_submissions(id),
  entity_type text not null check (entity_type in ('expense', 'claim', 'sales_invoice', 'supplier_invoice', 'income', 'bank_transaction')),
  entity_id uuid not null,
  primary key (submission_id, entity_type, entity_id)
);
create index accountant_submission_items_entity_idx on public.accountant_submission_items (entity_type, entity_id);

-- Secure, expiring download links (token stored hashed)
create table public.secure_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  submission_id uuid references public.accountant_submissions(id),
  bucket text not null default 'exports',
  file_path text not null,
  file_name text not null,
  expires_at timestamptz not null,
  max_downloads int not null default 10,
  download_count int not null default 0,
  last_downloaded_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.email_logs (
  id uuid primary key default gen_random_uuid(),
  to_addresses text[] not null,
  subject text not null,
  template text,
  entity_type text,
  entity_id uuid,
  provider_id text,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  error text,
  sent_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- Accountant requests for missing / supplementary documents
create table public.accountant_requests (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('expense', 'claim', 'sales_invoice', 'supplier_invoice', 'income', 'bank_transaction', 'general')),
  entity_id uuid,
  entity_ref text,
  submission_id uuid references public.accountant_submissions(id),
  request_type text not null default 'missing_document' check (request_type in ('missing_document', 'clarification', 'correction')),
  message text not null,
  status text not null default 'open' check (status in ('open', 'responded', 'resolved')),
  response text,
  requested_by uuid not null references public.profiles(id) default auth.uid(),
  responded_by uuid references public.profiles(id),
  responded_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  type text not null,
  title text not null,
  body text,
  link text,
  entity_type text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, read_at, created_at desc);

create or replace function public.notify_users(p_users uuid[], p_type text, p_title text, p_body text, p_link text, p_entity_type text default null, p_entity_id uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, title, body, link, entity_type, entity_id)
  select u, p_type, p_title, p_body, p_link, p_entity_type, p_entity_id
  from unnest(p_users) u where u is not null;
end $$;

create or replace function public.finance_user_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from public.profiles where is_active and role in ('owner', 'finance_admin')
$$;

create or replace function public.claim_history_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.claims;
begin
  select * into c from public.claims where id = new.claim_id;
  if new.to_status = 'pending_approval' then
    perform public.notify_users(array(select unnest(public.finance_user_ids()) except select auth.uid()), 'claim.submitted',
      'Claim ' || c.ref_no || ' awaiting approval', c.claimant_name || ' · MYR ' || to_char(c.total_amount, 'FM999,999,990.00'),
      '/claims/' || c.id, 'claim', c.id);
  elsif new.to_status in ('approved', 'rejected', 'returned_for_amendment', 'missing_documents', 'reimbursed') then
    perform public.notify_users(array[c.claimant_id]::uuid[], 'claim.' || new.to_status::text,
      'Claim ' || c.ref_no || ': ' || replace(new.to_status::text, '_', ' '), new.note, '/claims/' || c.id, 'claim', c.id);
  end if;
  return null;
end $$;
create trigger claim_history_notify after insert on public.claim_status_history
  for each row execute function public.claim_history_notify();

create or replace function public.accountant_request_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.notify_users(public.finance_user_ids(), 'accountant.request',
      'Accountant request: ' || coalesce(new.entity_ref, new.entity_type), new.message, '/accountant?tab=requests', new.entity_type, new.entity_id);
  elsif new.status = 'responded' and old.status <> 'responded' then
    perform public.notify_users(array[new.requested_by]::uuid[], 'accountant.request_responded',
      'Response: ' || coalesce(new.entity_ref, new.entity_type), new.response, '/accountant?tab=requests', new.entity_type, new.entity_id);
  end if;
  return null;
end $$;
create trigger accountant_request_notify after insert or update on public.accountant_requests
  for each row execute function public.accountant_request_notify();

-- ---------------------------------------------------------------------
-- Accountant access rule
-- ---------------------------------------------------------------------
create or replace function public.accountant_can_access(p_entity_type text, p_entity_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role('accountant') and (
    (select accountant_full_access from public.company_settings where id = 1)
    or exists (
      select 1 from public.accountant_submission_items i
      join public.accountant_submissions s on s.id = i.submission_id
      where i.entity_type = p_entity_type and i.entity_id = p_entity_id
        and s.status in ('sent', 'acknowledged', 'in_progress', 'completed')
        and auth.uid() = any(s.recipient_ids))
    -- expenses inside a claim that was sent are visible too
    or (p_entity_type = 'expense' and exists (
      select 1 from public.expenses e
      join public.accountant_submission_items i on i.entity_type = 'claim' and i.entity_id = e.claim_id
      join public.accountant_submissions s on s.id = i.submission_id
      where e.id = p_entity_id and s.status in ('sent', 'acknowledged', 'in_progress', 'completed') and auth.uid() = any(s.recipient_ids)))
  )
$$;

-- Accountant review: only accounting fields may be changed by accountants
create or replace function public.accountant_review(
  p_entity_type text, p_entity_id uuid, p_accounting_status public.accounting_status,
  p_accounting_code text default null, p_remarks text default null, p_category_id uuid default null, p_advance_treatment text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_finance() or public.accountant_can_access(p_entity_type, p_entity_id)) then
    raise exception 'Not authorised';
  end if;
  if p_entity_type = 'expense' then
    update public.expenses set accounting_status = p_accounting_status,
      accounting_code = coalesce(p_accounting_code, accounting_code),
      accountant_remarks = coalesce(p_remarks, accountant_remarks),
      category_id = coalesce(p_category_id, category_id),
      booked_at = case when p_accounting_status = 'booked' then now() else null end,
      booked_by = case when p_accounting_status = 'booked' then auth.uid() else null end
    where id = p_entity_id;
  elsif p_entity_type = 'claim' then
    update public.claims set accounting_status = p_accounting_status,
      accounting_code = coalesce(p_accounting_code, accounting_code),
      accountant_remarks = coalesce(p_remarks, accountant_remarks),
      advance_treatment = coalesce(p_advance_treatment, advance_treatment)
    where id = p_entity_id;
  elsif p_entity_type = 'sales_invoice' then
    update public.sales_invoices set accounting_status = p_accounting_status,
      accounting_code = coalesce(p_accounting_code, accounting_code),
      accountant_remarks = coalesce(p_remarks, accountant_remarks)
    where id = p_entity_id;
  elsif p_entity_type = 'supplier_invoice' then
    update public.supplier_invoices set accounting_status = p_accounting_status,
      accounting_code = coalesce(p_accounting_code, accounting_code),
      accountant_remarks = coalesce(p_remarks, accountant_remarks),
      category_id = coalesce(p_category_id, category_id)
    where id = p_entity_id;
  elsif p_entity_type = 'income' then
    update public.income_records set accounting_status = p_accounting_status,
      accounting_code = coalesce(p_accounting_code, accounting_code),
      accountant_remarks = coalesce(p_remarks, accountant_remarks)
    where id = p_entity_id;
  else
    raise exception 'Unsupported entity type %', p_entity_type;
  end if;
  perform public.log_action('accountant.review', p_entity_type, p_entity_id::text,
    'Accounting status → ' || p_accounting_status::text, jsonb_build_object('code', p_accounting_code, 'remarks', p_remarks));
end $$;

-- Mark a submission as sent (records are flagged as sent to the accountant)
create or replace function public.mark_submission_sent(p_submission uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.accountant_submissions;
begin
  if not public.is_finance() then raise exception 'Not authorised'; end if;
  select * into s from public.accountant_submissions where id = p_submission for update;
  if s.status <> 'draft' then raise exception 'Submission already sent'; end if;
  update public.accountant_submissions set status = 'sent', sent_at = now(), sent_by = auth.uid() where id = p_submission;
  update public.expenses e set sent_to_accountant_at = now(),
    accounting_status = case when e.accounting_status = 'not_sent' then 'pending_review' else e.accounting_status end
    from public.accountant_submission_items i where i.submission_id = p_submission and i.entity_type = 'expense' and i.entity_id = e.id;
  update public.claims c set sent_to_accountant_at = now(),
    accounting_status = case when c.accounting_status = 'not_sent' then 'pending_review' else c.accounting_status end,
    status = case when c.status = 'approved' then 'sent_to_accountant' else c.status end
    from public.accountant_submission_items i where i.submission_id = p_submission and i.entity_type = 'claim' and i.entity_id = c.id;
  insert into public.claim_status_history (claim_id, from_status, to_status, note)
    select c.id, 'approved', 'sent_to_accountant', 'Included in ' || s.ref_no
    from public.claims c join public.accountant_submission_items i on i.entity_type = 'claim' and i.entity_id = c.id
    where i.submission_id = p_submission and c.sent_to_accountant_at is not null and c.status = 'sent_to_accountant'
      and not exists (select 1 from public.claim_status_history h where h.claim_id = c.id and h.to_status = 'sent_to_accountant');
  update public.sales_invoices x set sent_to_accountant_at = now(),
    accounting_status = case when x.accounting_status = 'not_sent' then 'pending_review' else x.accounting_status end
    from public.accountant_submission_items i where i.submission_id = p_submission and i.entity_type = 'sales_invoice' and i.entity_id = x.id;
  update public.supplier_invoices x set sent_to_accountant_at = now(),
    accounting_status = case when x.accounting_status = 'not_sent' then 'pending_review' else x.accounting_status end
    from public.accountant_submission_items i where i.submission_id = p_submission and i.entity_type = 'supplier_invoice' and i.entity_id = x.id;
  update public.income_records x set
    accounting_status = case when x.accounting_status = 'not_sent' then 'pending_review' else x.accounting_status end
    from public.accountant_submission_items i where i.submission_id = p_submission and i.entity_type = 'income' and i.entity_id = x.id;
  perform public.notify_users(s.recipient_ids, 'accountant.package', 'New accounting package: ' || s.title,
    coalesce(s.message, 'Financial records have been shared with you.'), '/accountant/submissions/' || s.id, 'submission', s.id);
  perform public.log_action('accountant.send', 'accountant_submission', p_submission::text, 'Sent ' || s.ref_no || ' to accountant',
    jsonb_build_object('recipients', s.recipient_ids, 'emails', s.recipient_emails, 'methods', s.delivery_methods));
end $$;

-- ---------------------------------------------------------------------
-- Reporting views (security_invoker => RLS of the caller applies)
-- ---------------------------------------------------------------------
create or replace view public.v_expenses with (security_invoker = true) as
select e.*,
  cat.name as category_name,
  cat.name_zh as category_name_zh,
  cl.ref_no as claim_ref,
  cl.status as claim_status,
  case
    when e.funding_source = 'company' then 'company_paid'
    when cl.status in ('reimbursed', 'closed') then 'reimbursed'
    when cl.id is not null and cl.status not in ('rejected', 'cancelled') then 'claimed'
    else 'unclaimed'
  end as reimbursement_state,
  (e.status = 'approved') as counts_in_pl,
  creator.full_name as created_by_name
from public.expenses e
left join public.expense_categories cat on cat.id = e.category_id
left join public.claims cl on cl.id = e.claim_id
left join public.profiles creator on creator.id = e.created_by;

create or replace view public.v_sales_invoices with (security_invoker = true) as
select s.*,
  (s.total - s.amount_paid + s.amount_refunded) as balance_due,
  case
    when s.status in ('issued', 'unpaid', 'partially_paid') and s.due_date < public.my_today() then 'overdue'
    else s.status::text
  end as effective_status,
  bu.name as business_unit_name
from public.sales_invoices s
left join public.business_units bu on bu.id = s.business_unit_id;

create or replace view public.v_supplier_invoices with (security_invoker = true) as
select s.*,
  (s.total_amount - s.amount_paid) as outstanding_amount,
  case
    when s.payment_status in ('unpaid', 'partially_paid') and s.due_date < public.my_today() then 'overdue'
    when s.payment_status in ('unpaid', 'partially_paid') and s.due_date <= public.my_today() + 7 then 'due_soon'
    else s.payment_status
  end as effective_status,
  cat.name as category_name
from public.supplier_invoices s
left join public.expense_categories cat on cat.id = s.category_id;

create or replace view public.v_account_balances with (security_invoker = true) as
select a.*,
  a.opening_balance
    + coalesce(sum(case when t.direction = 'in' then t.amount else -t.amount end) filter (where not t.is_void and t.transaction_date >= a.opening_date), 0)
    as current_balance,
  max(t.transaction_date) filter (where not t.is_void) as last_transaction_date
from public.financial_accounts a
left join public.bank_transactions t on t.account_id = a.id
group by a.id;

-- ---------------------------------------------------------------------
-- Dashboard summary — every figure is a SUM over records the caller can see
-- ---------------------------------------------------------------------
create or replace function public.dashboard_summary(p_from date, p_to date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare r jsonb;
begin
  if not public.has_role('owner', 'finance_admin', 'accountant') then
    raise exception 'Not authorised';
  end if;
  select jsonb_build_object(
    'revenue', (select coalesce(sum(amount_myr), 0) from public.income_records where not is_void and income_date between p_from and p_to),
    'revenue_count', (select count(*) from public.income_records where not is_void and income_date between p_from and p_to),
    'gateway_fees', (select coalesce(sum(gateway_fee), 0) from public.income_records where not is_void and income_date between p_from and p_to),
    'expenses', (select coalesce(sum(amount_myr), 0) from public.expenses where status = 'approved' and transaction_date between p_from and p_to),
    'expenses_count', (select count(*) from public.expenses where status = 'approved' and transaction_date between p_from and p_to),
    'pending_claims_amount', (select coalesce(sum(total_amount), 0) from public.claims where status in ('pending_approval', 'returned_for_amendment', 'missing_documents')),
    'pending_claims_count', (select count(*) from public.claims where status in ('pending_approval', 'returned_for_amendment', 'missing_documents')),
    'approved_claims_amount', (select coalesce(sum(total_amount), 0) from public.claims where status in ('approved', 'sent_to_accountant', 'processing_payment')),
    'approved_claims_count', (select count(*) from public.claims where status in ('approved', 'sent_to_accountant', 'processing_payment')),
    'outstanding_invoices_amount', (select coalesce(sum(total_myr - round((amount_paid - amount_refunded) * exchange_rate, 2)), 0) from public.sales_invoices where status in ('issued', 'unpaid', 'partially_paid')),
    'outstanding_invoices_count', (select count(*) from public.sales_invoices where status in ('issued', 'unpaid', 'partially_paid')),
    'overdue_invoices_count', (select count(*) from public.sales_invoices where status in ('issued', 'unpaid', 'partially_paid') and due_date < public.my_today()),
    'paid_invoices_amount', (select coalesce(sum(total_myr), 0) from public.sales_invoices where status = 'paid' and invoice_date between p_from and p_to),
    'paid_invoices_count', (select count(*) from public.sales_invoices where status = 'paid' and invoice_date between p_from and p_to),
    'cash_in', (select coalesce(sum(amount), 0) from public.bank_transactions t join public.financial_accounts a on a.id = t.account_id
                 where not t.is_void and not t.is_transfer and t.direction = 'in' and a.currency = 'MYR' and t.transaction_date between p_from and p_to),
    'cash_out', (select coalesce(sum(amount), 0) from public.bank_transactions t join public.financial_accounts a on a.id = t.account_id
                 where not t.is_void and not t.is_transfer and t.direction = 'out' and a.currency = 'MYR' and t.transaction_date between p_from and p_to),
    'bank_balance', (select coalesce(sum(current_balance), 0) from public.v_account_balances where is_active and currency = 'MYR' and account_type <> 'founder_advance'),
    'accounts_count', (select count(*) from public.financial_accounts where is_active),
    'upcoming_supplier_payments_amount', (select coalesce(sum(round((total_amount - amount_paid) * exchange_rate, 2)), 0) from public.supplier_invoices
                 where payment_status in ('unpaid', 'partially_paid') and due_date <= public.my_today() + 14),
    'upcoming_supplier_payments_count', (select count(*) from public.supplier_invoices where payment_status in ('unpaid', 'partially_paid') and due_date <= public.my_today() + 14),
    'missing_receipts_count', (select count(*) from public.expenses where status not in ('void', 'rejected') and receipt_missing),
    'missing_receipts_amount', (select coalesce(sum(amount_myr), 0) from public.expenses where status not in ('void', 'rejected') and receipt_missing),
    'accountant_open_requests', (select count(*) from public.accountant_requests where status = 'open'),
    'accountant_pending_review', (select count(*) from public.expenses where accounting_status in ('pending_review', 'query', 'missing_documents'))
                                 + (select count(*) from public.claims where accounting_status in ('pending_review', 'query', 'missing_documents')),
    'unsent_expenses_count', (select count(*) from public.expenses where status = 'approved' and accounting_status = 'not_sent'),
    'director_advance_outstanding', (select coalesce(sum(e.amount_myr), 0) from public.expenses e
                 join public.profiles p on p.id = e.paid_by
                 left join public.claims c on c.id = e.claim_id
                 where p.is_director and e.funding_source = 'personal' and e.status in ('approved', 'pending_approval')
                   and coalesce(c.status::text, '') not in ('reimbursed', 'closed'))
  ) into r;
  return r;
end $$;

create or replace function public.dashboard_trends(p_from date, p_to date) returns table (
  month date, revenue numeric, expenses numeric
) language sql stable security invoker set search_path = public as $$
  with months as (
    select generate_series(date_trunc('month', p_from)::date, date_trunc('month', p_to)::date, interval '1 month')::date as month
  )
  select m.month,
    coalesce((select sum(amount_myr) from public.income_records i where not i.is_void and date_trunc('month', i.income_date) = m.month), 0),
    coalesce((select sum(amount_myr) from public.expenses e where e.status = 'approved' and date_trunc('month', e.transaction_date) = m.month), 0)
  from months m order by m.month
$$;

create or replace function public.expense_by_category(p_from date, p_to date) returns table (category text, category_zh text, amount numeric, count bigint)
language sql stable security invoker set search_path = public as $$
  select coalesce(c.name, 'Uncategorised'), c.name_zh, sum(e.amount_myr), count(*)
  from public.expenses e left join public.expense_categories c on c.id = e.category_id
  where e.status = 'approved' and e.transaction_date between p_from and p_to
  group by c.name, c.name_zh order by 3 desc
$$;

create or replace function public.revenue_by_business_unit(p_from date, p_to date) returns table (business_unit text, business_unit_zh text, amount numeric, count bigint)
language sql stable security invoker set search_path = public as $$
  select coalesce(b.name, 'Unassigned'), b.name_zh, sum(i.amount_myr), count(*)
  from public.income_records i left join public.business_units b on b.id = i.business_unit_id
  where not i.is_void and i.income_date between p_from and p_to
  group by b.name, b.name_zh order by 3 desc
$$;

create or replace function public.similarity_simple(a text, b text) returns boolean
language sql immutable as $$
  select regexp_replace(lower(coalesce(a, '')), '[^[:alnum:]]', '', 'g') <> ''
     and (position(regexp_replace(lower(coalesce(a, '')), '[^[:alnum:]]', '', 'g') in regexp_replace(lower(coalesce(b, '')), '[^[:alnum:]]', '', 'g')) > 0
       or position(regexp_replace(lower(coalesce(b, '')), '[^[:alnum:]]', '', 'g') in regexp_replace(lower(coalesce(a, '')), '[^[:alnum:]]', '', 'g')) > 0)
$$;

-- Duplicate receipt detection (SECURITY DEFINER so employees are warned about duplicates submitted by others): same file hash, or same vendor+amount+date, or same receipt/invoice number
create or replace function public.find_duplicate_expenses(
  p_sha256 text, p_vendor text, p_date date, p_amount numeric, p_currency text, p_receipt_number text, p_invoice_number text, p_exclude uuid default null)
returns table (expense_id uuid, ref_no text, vendor_name text, transaction_date date, original_amount numeric, currency char(3), reasons text[])
language sql stable security definer set search_path = public as $$
  select e.id, e.ref_no, e.vendor_name, e.transaction_date, e.original_amount, e.currency,
    array_remove(array[
      case when p_sha256 is not null and exists (select 1 from public.attachments a where a.entity_type = 'expense' and a.entity_id = e.id and a.sha256 = p_sha256) then 'same_file' end,
      case when p_receipt_number is not null and p_receipt_number <> '' and lower(e.receipt_number) = lower(p_receipt_number) then 'same_receipt_number' end,
      case when p_invoice_number is not null and p_invoice_number <> '' and lower(e.invoice_number) = lower(p_invoice_number) then 'same_invoice_number' end,
      case when p_amount is not null and e.original_amount = p_amount and e.currency = p_currency and p_date is not null and e.transaction_date = p_date
                and p_vendor is not null and similarity_simple(e.vendor_name, p_vendor) then 'same_vendor_date_amount' end,
      case when p_amount is not null and e.original_amount = p_amount and e.currency = p_currency and p_date is not null and e.transaction_date = p_date
                and not (p_vendor is not null and similarity_simple(e.vendor_name, p_vendor)) then 'same_date_amount' end
    ], null) as reasons
  from public.expenses e
  where public.is_active_user() and e.status <> 'void' and (p_exclude is null or e.id <> p_exclude)
    and (
      (p_sha256 is not null and exists (select 1 from public.attachments a where a.entity_type = 'expense' and a.entity_id = e.id and a.sha256 = p_sha256))
      or (p_receipt_number is not null and p_receipt_number <> '' and lower(e.receipt_number) = lower(p_receipt_number))
      or (p_invoice_number is not null and p_invoice_number <> '' and lower(e.invoice_number) = lower(p_invoice_number))
      or (p_amount is not null and e.original_amount = p_amount and e.currency = p_currency and e.transaction_date = p_date)
    )
  limit 10
$$;
