-- =====================================================================
-- DK Healing AI Office — 0002 Finance: reference data, accounts,
-- attachments, expenses, receipt scans, claims, invoices, revenue.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------
create table public.currencies (
  code char(3) primary key,
  name text not null,
  symbol text not null,
  decimals smallint not null default 2,
  is_active boolean not null default true,
  sort_order int not null default 100
);
insert into public.currencies (code, name, symbol, sort_order) values
  ('MYR', 'Malaysian Ringgit', 'RM', 1),
  ('SGD', 'Singapore Dollar', 'S$', 2),
  ('CNY', 'Chinese Yuan', '¥', 3),
  ('USD', 'US Dollar', 'US$', 4),
  ('GBP', 'British Pound', '£', 5),
  ('EUR', 'Euro', '€', 6),
  ('HKD', 'Hong Kong Dollar', 'HK$', 7),
  ('TWD', 'New Taiwan Dollar', 'NT$', 8),
  ('AUD', 'Australian Dollar', 'A$', 9),
  ('THB', 'Thai Baht', '฿', 10),
  ('JPY', 'Japanese Yen', '¥', 11);

-- Rates entered by Finance (units of MYR per 1 unit of currency). Expenses snapshot the rate used.
create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  currency char(3) not null references public.currencies(code),
  rate_to_myr numeric(18,8) not null check (rate_to_myr > 0),
  effective_date date not null,
  source text not null default 'manual',
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (currency, effective_date)
);

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  name_zh text,
  account_code text,        -- default Chart-of-Accounts code; Accountant may override per record
  description text,
  is_active boolean not null default true,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger expense_categories_updated_at before update on public.expense_categories
  for each row execute function public.set_updated_at();

insert into public.expense_categories (name, name_zh, sort_order) values
  ('Office Expenses', '办公费用', 10),
  ('Rental & Utilities', '租金及水电', 20),
  ('Software & AI Subscription', '软件及 AI 订阅', 30),
  ('Website & IT Development', '网站及 IT 开发', 40),
  ('Marketing & Advertising', '市场推广及广告', 50),
  ('Travel & Transportation', '差旅及交通', 60),
  ('Accommodation', '住宿', 70),
  ('Meals & Entertainment', '餐饮及招待', 80),
  ('Professional Fees', '专业服务费', 90),
  ('Accounting & Secretarial Fees', '会计及秘书费', 100),
  ('Religious & Ceremony Materials', '宗教及法会物资', 110),
  ('Product Purchases', '产品采购', 120),
  ('Inventory', '库存', 130),
  ('Packaging & Delivery', '包装及运送', 140),
  ('Bank Charges', '银行手续费', 150),
  ('Staff Expenses', '员工费用', 160),
  ('Other Expenses', '其他费用', 999);

create table public.business_units (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  name_zh text,
  account_code text,
  is_active boolean not null default true,
  sort_order int not null default 100
);
insert into public.business_units (name, name_zh, sort_order) values
  ('Feng Shui Consultation', '风水咨询', 10),
  ('Spiritual Consultation', '玄学咨询', 20),
  ('Dharma Assembly', '法会服务', 30),
  ('Crystal & Accessories', '天然水晶及饰品', 40),
  ('Membership Subscription', '会员订阅', 50),
  ('Online Booking', '线上预约', 60),
  ('Game & Digital Services', '游戏及数字服务', 70),
  ('Other Services', '其他服务', 999);

-- Chart of accounts & tax codes (configurable; empty by default — to be set up with the Accountant)
create table public.chart_of_accounts (
  code text primary key,
  name text not null,
  account_type text not null check (account_type in ('asset', 'liability', 'equity', 'income', 'expense')),
  is_active boolean not null default true
);
create table public.tax_codes (
  code text primary key,
  description text not null,
  rate numeric(6,3) not null default 0,
  tax_type text not null default 'none' check (tax_type in ('none', 'sales_tax', 'service_tax', 'exempt', 'other')),
  is_active boolean not null default true
);

-- ---------------------------------------------------------------------
-- Money accounts (bank / cash / Stripe / e-wallet / founder advance)
-- ---------------------------------------------------------------------
create type public.account_type as enum ('bank', 'cash', 'stripe', 'ewallet', 'founder_advance', 'other');

create table public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  account_type public.account_type not null,
  currency char(3) not null default 'MYR' references public.currencies(code),
  bank_name text,
  account_number_last4 text,
  opening_balance numeric(16,2) not null default 0,
  opening_date date not null default public.my_today(),
  is_active boolean not null default true,
  notes text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger financial_accounts_updated_at before update on public.financial_accounts
  for each row execute function public.set_updated_at();

create table public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  account_id uuid not null references public.financial_accounts(id),
  transaction_date date not null,
  description text not null,
  direction text not null check (direction in ('in', 'out')),
  amount numeric(16,2) not null check (amount > 0),     -- in account currency
  reference text,
  is_transfer boolean not null default false,            -- internal transfers never count as income/expense
  transfer_pair_id uuid,
  source text not null default 'manual' check (source in ('manual', 'import', 'expense', 'claim', 'sales_invoice', 'supplier_invoice', 'transfer', 'api')),
  matched_type text check (matched_type in ('expense', 'claim', 'sales_invoice', 'supplier_invoice', 'income')),
  matched_id uuid,
  match_status text not null default 'unmatched' check (match_status in ('unmatched', 'matched', 'ignored')),
  is_void boolean not null default false,
  void_reason text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index bank_transactions_account_idx on public.bank_transactions (account_id, transaction_date);

create or replace function public.bank_tx_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ref_no is null then new.ref_no := public.next_ref('TXN', new.transaction_date); end if;
  if new.matched_id is not null and new.match_status = 'unmatched' then new.match_status := 'matched'; end if;
  if new.is_transfer then new.match_status := 'matched'; end if;
  return new;
end $$;
create trigger bank_tx_defaults before insert on public.bank_transactions
  for each row execute function public.bank_tx_defaults();

-- Internal transfer: two linked transactions, flagged as transfers
create or replace function public.create_transfer(p_from uuid, p_to uuid, p_date date, p_amount numeric, p_to_amount numeric, p_description text, p_reference text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_pair uuid := gen_random_uuid();
begin
  if not public.is_finance() then raise exception 'Not authorised'; end if;
  if p_from = p_to then raise exception 'Choose two different accounts'; end if;
  insert into public.bank_transactions (account_id, transaction_date, description, direction, amount, reference, is_transfer, transfer_pair_id, source)
  values (p_from, p_date, coalesce(p_description, 'Internal transfer'), 'out', p_amount, p_reference, true, v_pair, 'transfer'),
         (p_to, p_date, coalesce(p_description, 'Internal transfer'), 'in', coalesce(p_to_amount, p_amount), p_reference, true, v_pair, 'transfer');
  return v_pair;
end $$;

-- ---------------------------------------------------------------------
-- Attachments (original files are kept forever; re-uploads create a new version)
-- ---------------------------------------------------------------------
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  bucket text not null default 'attachments',
  storage_path text not null,          -- same object may be linked to a correction record
  processed_path text,              -- enhanced / cropped copy used for preview & OCR
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  sha256 text,
  kind text not null default 'receipt' check (kind in ('receipt', 'invoice', 'payment_proof', 'supporting', 'bank_statement', 'claim_form', 'einvoice', 'other')),
  entity_type text check (entity_type in ('expense', 'claim', 'sales_invoice', 'supplier_invoice', 'receipt_scan', 'bank_transaction', 'income')),
  entity_id uuid,
  version int not null default 1,
  is_current boolean not null default true,
  replaces_id uuid references public.attachments(id),
  uploaded_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index attachments_entity_idx on public.attachments (entity_type, entity_id);
create index attachments_sha_idx on public.attachments (sha256);

-- ---------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------
create type public.expense_status as enum ('draft', 'pending_approval', 'approved', 'rejected', 'void');
create type public.accounting_status as enum ('not_sent', 'pending_review', 'reviewed', 'query', 'missing_documents', 'booked');
create type public.payment_method as enum ('bank_transfer', 'credit_card', 'debit_card', 'cash', 'ewallet', 'online_banking', 'cheque', 'stripe', 'paypal', 'other');

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  transaction_date date not null,
  vendor_name text not null,
  category_id uuid references public.expense_categories(id),
  description text,
  currency char(3) not null default 'MYR' references public.currencies(code),
  original_amount numeric(16,2) not null check (original_amount >= 0),
  exchange_rate numeric(18,8) not null default 1 check (exchange_rate > 0),
  amount_myr numeric(16,2) not null default 0,            -- computed by trigger
  tax_amount numeric(16,2) not null default 0 check (tax_amount >= 0),  -- in original currency
  tax_amount_myr numeric(16,2) not null default 0,
  tax_code text references public.tax_codes(code),
  receipt_number text,
  invoice_number text,
  payment_method public.payment_method,
  paid_by uuid references public.profiles(id),           -- person who paid (for personal payments)
  paid_by_name text,
  funding_source text not null default 'company' check (funding_source in ('company', 'personal')),
  payment_account_id uuid references public.financial_accounts(id),  -- company account used (optional)
  related_project text,
  supplier_invoice_id uuid,      -- FK added after supplier_invoices is created
  status public.expense_status not null default 'draft',
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  rejection_reason text,
  claim_id uuid,                 -- FK added after claims is created
  accounting_status public.accounting_status not null default 'not_sent',
  accounting_code text,
  accountant_remarks text,
  sent_to_accountant_at timestamptz,
  booked_at timestamptz,
  booked_by uuid references public.profiles(id),
  receipt_missing boolean not null default true,           -- maintained by trigger from attachments
  ai_extracted boolean not null default false,
  corrects_expense_id uuid references public.expenses(id), -- correction record pointing at the voided original
  void_reason text,
  voided_at timestamptz,
  voided_by uuid references public.profiles(id),
  created_by uuid not null references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index expenses_date_idx on public.expenses (transaction_date);
create index expenses_claim_idx on public.expenses (claim_id);
create index expenses_created_by_idx on public.expenses (created_by);
create index expenses_paid_by_idx on public.expenses (paid_by);

create or replace function public.expenses_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_financial_changed boolean;
begin
  if tg_op = 'INSERT' then
    if new.ref_no is null then new.ref_no := public.next_ref('EXP', new.transaction_date); end if;
    if new.paid_by is null and new.funding_source = 'personal' then new.paid_by := coalesce(new.created_by, auth.uid()); end if;
  end if;
  if new.currency = 'MYR' then new.exchange_rate := 1; end if;
  new.amount_myr := round(new.original_amount * new.exchange_rate, 2);
  new.tax_amount_myr := round(new.tax_amount * new.exchange_rate, 2);
  if new.paid_by is not null and (new.paid_by_name is null or new.paid_by_name = '') then
    select full_name into new.paid_by_name from public.profiles where id = new.paid_by;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'void' then
      raise exception 'Expense % is void and cannot be changed', old.ref_no;
    end if;
    v_financial_changed := (new.transaction_date, new.vendor_name, new.currency, new.original_amount, new.exchange_rate, new.tax_amount, new.funding_source, new.paid_by)
      is distinct from (old.transaction_date, old.vendor_name, old.currency, old.original_amount, old.exchange_rate, old.tax_amount, old.funding_source, old.paid_by);
    if v_financial_changed and old.accounting_status = 'booked' then
      raise exception 'Expense % is booked by the Accountant. Void it and create a correction record instead.', old.ref_no;
    end if;
    if v_financial_changed and old.claim_id is not null and exists (
      select 1 from public.claims c where c.id = old.claim_id
      and c.status in ('approved', 'sent_to_accountant', 'processing_payment', 'reimbursed', 'closed')) then
      raise exception 'Expense % belongs to an approved claim and cannot be changed', old.ref_no;
    end if;
    if new.status = 'void' and old.status <> 'void' then
      if old.claim_id is not null and exists (
        select 1 from public.claims c where c.id = old.claim_id and c.status in ('reimbursed', 'closed')) then
        raise exception 'Expense % has been reimbursed; record a correction instead of voiding', old.ref_no;
      end if;
      new.voided_at := now();
      new.voided_by := auth.uid();
      new.claim_id := null;
    end if;
  end if;
  return new;
end $$;
create trigger expenses_before_write before insert or update on public.expenses
  for each row execute function public.expenses_before_write();
create trigger expenses_updated_at before update on public.expenses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- AI receipt scans (OCR results awaiting human confirmation)
-- ---------------------------------------------------------------------
create table public.receipt_scans (
  id uuid primary key default gen_random_uuid(),
  attachment_id uuid not null references public.attachments(id),
  status text not null default 'uploaded' check (status in ('uploaded', 'processing', 'needs_review', 'failed', 'confirmed', 'discarded')),
  model text,
  raw_result jsonb,            -- exactly what the model returned
  extracted jsonb,             -- normalised fields
  uncertain_fields text[] not null default '{}',
  suggested_category_id uuid references public.expense_categories(id),
  duplicate_candidates jsonb not null default '[]',
  error text,
  expense_id uuid references public.expenses(id),
  created_by uuid not null references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  confirmed_at timestamptz
);
create index receipt_scans_creator_idx on public.receipt_scans (created_by, status);

-- ---------------------------------------------------------------------
-- Claims (reimbursements & director advances)
-- ---------------------------------------------------------------------
create type public.claim_status as enum (
  'draft', 'submitted', 'pending_approval', 'approved', 'sent_to_accountant', 'processing_payment',
  'reimbursed', 'closed', 'rejected', 'returned_for_amendment', 'missing_documents', 'cancelled');

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  claimant_id uuid not null references public.profiles(id),
  claimant_name text,
  department text,
  claim_type text not null default 'reimbursement' check (claim_type in ('reimbursement', 'director_advance')),
  period_start date,
  period_end date,
  currency char(3) not null default 'MYR' references public.currencies(code),
  total_amount numeric(16,2) not null default 0,      -- MYR, maintained from expenses
  item_count int not null default 0,
  bank_name text,
  bank_account_name text,
  bank_account_number text,
  status public.claim_status not null default 'draft',
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id),
  reimbursed_at date,
  payment_reference text,
  payment_account_id uuid references public.financial_accounts(id),
  remarks text,
  approver_remarks text,
  advance_treatment text,         -- set by Accountant, e.g. "Amount due to director" (depends on legal entity)
  accounting_status public.accounting_status not null default 'not_sent',
  accounting_code text,
  accountant_remarks text,
  sent_to_accountant_at timestamptz,
  created_by uuid not null references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index claims_claimant_idx on public.claims (claimant_id, status);
create trigger claims_updated_at before update on public.claims
  for each row execute function public.set_updated_at();

alter table public.expenses add constraint expenses_claim_fk foreign key (claim_id) references public.claims(id);

create table public.claim_status_history (
  id bigint generated always as identity primary key,
  claim_id uuid not null references public.claims(id),
  from_status public.claim_status,
  to_status public.claim_status not null,
  note text,
  changed_by uuid references public.profiles(id) default auth.uid(),
  changed_at timestamptz not null default now()
);

create or replace function public.claims_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = new.claimant_id;
  if new.ref_no is null then new.ref_no := public.next_ref('CLM'); end if;
  new.claimant_name := coalesce(nullif(new.claimant_name, ''), p.full_name);
  new.department := coalesce(new.department, p.department);
  new.bank_name := coalesce(new.bank_name, p.bank_name);
  new.bank_account_name := coalesce(new.bank_account_name, p.bank_account_name);
  new.bank_account_number := coalesce(new.bank_account_number, p.bank_account_number);
  if p.is_director then new.claim_type := 'director_advance'; end if;
  new.status := 'draft';
  return new;
end $$;
create trigger claims_before_insert before insert on public.claims
  for each row execute function public.claims_before_insert();

-- Recalculate claim totals whenever expenses move in/out of a claim or change amount
create or replace function public.recalc_claim(p_claim uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_claim is null then return; end if;
  update public.claims c set
    total_amount = coalesce((select sum(amount_myr) from public.expenses e where e.claim_id = c.id and e.status <> 'void'), 0),
    item_count = (select count(*) from public.expenses e where e.claim_id = c.id and e.status <> 'void'),
    period_start = (select min(transaction_date) from public.expenses e where e.claim_id = c.id and e.status <> 'void'),
    period_end = (select max(transaction_date) from public.expenses e where e.claim_id = c.id and e.status <> 'void')
  where c.id = p_claim;
end $$;

create or replace function public.expenses_after_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.claim_id is distinct from new.claim_id then
    perform public.recalc_claim(old.claim_id);
  end if;
  perform public.recalc_claim(new.claim_id);
  return new;
end $$;
create trigger expenses_after_write after insert or update on public.expenses
  for each row execute function public.expenses_after_write();

-- Add / remove expenses on a claim (validates ownership, funding and duplicates)
create or replace function public.claim_set_expenses(p_claim uuid, p_expense_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.claims;
  bad record;
begin
  select * into c from public.claims where id = p_claim for update;
  if not found then raise exception 'Claim not found'; end if;
  if c.status not in ('draft', 'returned_for_amendment', 'missing_documents') then
    raise exception 'Claim % can only be edited while Draft or Returned', c.ref_no;
  end if;
  if not (c.claimant_id = auth.uid() or c.created_by = auth.uid() or public.is_finance()) then
    raise exception 'Not authorised';
  end if;
  select e.ref_no, e.claim_id, e.funding_source, e.status, e.paid_by into bad
  from public.expenses e
  where e.id = any(p_expense_ids)
    and (e.status = 'void' or e.funding_source <> 'personal'
         or (e.claim_id is not null and e.claim_id <> p_claim
             and not exists (select 1 from public.claims oc where oc.id = e.claim_id and oc.status in ('rejected', 'cancelled')))
         or e.paid_by is distinct from c.claimant_id)
  limit 1;
  if found then
    raise exception 'Expense % cannot be claimed (must be a personal payment by the claimant, not void, and not already in another claim)', bad.ref_no;
  end if;
  update public.expenses set claim_id = null where claim_id = p_claim and not (id = any(p_expense_ids));
  update public.expenses e set claim_id = p_claim where e.id = any(p_expense_ids)
    and (e.claim_id is null or exists (select 1 from public.claims oc where oc.id = e.claim_id and oc.status in ('rejected', 'cancelled')));
  perform public.recalc_claim(p_claim);
end $$;

-- Claim workflow state machine (server-side source of truth)
create or replace function public.claim_transition(
  p_claim uuid, p_to public.claim_status, p_note text default null,
  p_payment_reference text default null, p_reimbursed_at date default null, p_payment_account uuid default null)
returns public.claims language plpgsql security definer set search_path = public as $$
declare
  c public.claims;
  v_role public.app_role := public.auth_role();
  v_is_claimant boolean;
  v_is_finance boolean := public.is_finance();
  v_is_accountant boolean := public.has_role('accountant');
  v_from public.claim_status;
  v_missing int;
begin
  if v_role is null then raise exception 'Not authenticated'; end if;
  select * into c from public.claims where id = p_claim for update;
  if not found then raise exception 'Claim not found'; end if;
  v_from := c.status;
  v_is_claimant := (c.claimant_id = auth.uid() or c.created_by = auth.uid());

  if p_to = 'pending_approval' then
    if v_from not in ('draft', 'returned_for_amendment', 'missing_documents') then raise exception 'Cannot submit from %', v_from; end if;
    if not (v_is_claimant or v_is_finance) then raise exception 'Only the claimant can submit this claim'; end if;
    if c.item_count = 0 then raise exception 'Add at least one expense before submitting'; end if;
    update public.claims set status = 'pending_approval', submitted_at = coalesce(submitted_at, now()) where id = p_claim;
    if v_from = 'draft' then
      insert into public.claim_status_history (claim_id, from_status, to_status, note) values (p_claim, 'draft', 'submitted', p_note);
      v_from := 'submitted';
    end if;
    update public.expenses set status = 'pending_approval' where claim_id = p_claim and status in ('draft', 'rejected');

  elsif p_to in ('approved', 'rejected', 'returned_for_amendment') then
    if v_from <> 'pending_approval' then raise exception 'Claim is not pending approval'; end if;
    if not v_is_finance then raise exception 'Only Owner or Finance can approve / reject claims'; end if;
    if c.claimant_id = auth.uid() and v_role <> 'owner' then raise exception 'You cannot approve your own claim'; end if;
    if p_to in ('rejected', 'returned_for_amendment') and coalesce(trim(p_note), '') = '' then
      raise exception 'Please give a reason';
    end if;
    if p_to = 'approved' then
      update public.claims set status = 'approved', approved_at = now(), approved_by = auth.uid(), approver_remarks = coalesce(p_note, approver_remarks) where id = p_claim;
      update public.expenses set status = 'approved', approved_by = auth.uid(), approved_at = now() where claim_id = p_claim and status <> 'void';
    elsif p_to = 'rejected' then
      -- Expenses stay linked for history, but may be moved into a new claim (see claim_set_expenses)
      update public.claims set status = 'rejected', approver_remarks = p_note where id = p_claim;
      update public.expenses set status = 'rejected', rejection_reason = p_note where claim_id = p_claim and status = 'pending_approval';
    else
      update public.claims set status = 'returned_for_amendment', approver_remarks = p_note where id = p_claim;
    end if;

  elsif p_to = 'missing_documents' then
    if v_from not in ('pending_approval', 'approved', 'sent_to_accountant') then raise exception 'Cannot flag missing documents from %', v_from; end if;
    if not (v_is_finance or v_is_accountant) then raise exception 'Not authorised'; end if;
    update public.claims set status = 'missing_documents', approver_remarks = coalesce(p_note, approver_remarks) where id = p_claim;

  elsif p_to = 'sent_to_accountant' then
    if v_from <> 'approved' then raise exception 'Only approved claims can be sent to the Accountant'; end if;
    if not v_is_finance then raise exception 'Not authorised'; end if;
    update public.claims set status = 'sent_to_accountant', sent_to_accountant_at = now(),
      accounting_status = case when accounting_status = 'not_sent' then 'pending_review' else accounting_status end where id = p_claim;

  elsif p_to = 'processing_payment' then
    if v_from not in ('approved', 'sent_to_accountant') then raise exception 'Claim must be approved first'; end if;
    if not v_is_finance then raise exception 'Not authorised'; end if;
    update public.claims set status = 'processing_payment' where id = p_claim;

  elsif p_to = 'reimbursed' then
    if v_from not in ('approved', 'sent_to_accountant', 'processing_payment') then raise exception 'Claim must be approved first'; end if;
    if not v_is_finance then raise exception 'Not authorised'; end if;
    if coalesce(trim(p_payment_reference), '') = '' then raise exception 'Payment reference is required'; end if;
    update public.claims set status = 'reimbursed', payment_reference = p_payment_reference,
      reimbursed_at = coalesce(p_reimbursed_at, public.my_today()), payment_account_id = p_payment_account where id = p_claim;
    if p_payment_account is not null then
      insert into public.bank_transactions (account_id, transaction_date, description, direction, amount, reference, source, matched_type, matched_id)
      values (p_payment_account, coalesce(p_reimbursed_at, public.my_today()), 'Claim reimbursement ' || c.ref_no || ' — ' || coalesce(c.claimant_name, ''),
              'out', c.total_amount, p_payment_reference, 'claim', 'claim', p_claim);
    end if;

  elsif p_to = 'closed' then
    if v_from <> 'reimbursed' then raise exception 'Only reimbursed claims can be closed'; end if;
    if not v_is_finance then raise exception 'Not authorised'; end if;
    update public.claims set status = 'closed' where id = p_claim;

  elsif p_to = 'cancelled' then
    if v_from not in ('draft', 'pending_approval', 'returned_for_amendment', 'missing_documents') then raise exception 'Cannot cancel from %', v_from; end if;
    if not (v_is_claimant or v_is_finance) then raise exception 'Not authorised'; end if;
    update public.claims set status = 'cancelled' where id = p_claim;
    update public.expenses set status = 'draft' where claim_id = p_claim and status = 'pending_approval';
  else
    raise exception 'Unsupported transition to %', p_to;
  end if;

  insert into public.claim_status_history (claim_id, from_status, to_status, note) values (p_claim, v_from, p_to, p_note);
  select * into c from public.claims where id = p_claim;
  return c;
end $$;

-- ---------------------------------------------------------------------
-- Customers (minimal for Phase 1 invoicing; full CRM in Phase 3)
-- ---------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  full_name text not null,
  company_name text,
  email text,
  phone text,
  country text default 'Malaysia',
  preferred_language text default 'zh',
  billing_address text,
  tin text,                      -- buyer TIN (for e-Invoice readiness)
  id_number text,                -- buyer NRIC / passport / BRN (sensitive)
  membership_status text,
  referral_code text,
  remarks text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();
create or replace function public.customers_ref() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ref_no is null then new.ref_no := public.next_ref('CUS'); end if;
  return new;
end $$;
create trigger customers_ref before insert on public.customers for each row execute function public.customers_ref();

-- ---------------------------------------------------------------------
-- Sales invoices
-- ---------------------------------------------------------------------
create type public.sales_invoice_status as enum ('draft', 'issued', 'unpaid', 'partially_paid', 'paid', 'overdue', 'cancelled', 'refunded');

create table public.sales_invoices (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  customer_id uuid references public.customers(id),
  customer_name text not null,          -- snapshot at issue time
  customer_email text,
  customer_phone text,
  billing_address text,
  customer_tin text,
  business_unit_id uuid references public.business_units(id),
  invoice_date date not null default public.my_today(),
  due_date date not null default (public.my_today() + 14),
  currency char(3) not null default 'MYR' references public.currencies(code),
  exchange_rate numeric(18,8) not null default 1 check (exchange_rate > 0),
  subtotal numeric(16,2) not null default 0,
  discount_total numeric(16,2) not null default 0,
  tax_total numeric(16,2) not null default 0,
  total numeric(16,2) not null default 0,
  total_myr numeric(16,2) not null default 0,
  amount_paid numeric(16,2) not null default 0,
  amount_refunded numeric(16,2) not null default 0,
  status public.sales_invoice_status not null default 'draft',
  payment_terms text,
  payment_method text,
  notes text,
  public_token uuid not null default gen_random_uuid() unique,  -- shareable payment link
  issued_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  -- LHDN MyInvois readiness: a PDF invoice is NEVER marked validated by this system
  einvoice_status text not null default 'not_submitted' check (einvoice_status in ('not_submitted', 'submitted', 'valid', 'invalid', 'cancelled')),
  einvoice_uuid text,
  einvoice_long_id text,
  einvoice_submitted_at timestamptz,
  einvoice_validated_at timestamptz,
  accounting_status public.accounting_status not null default 'not_sent',
  accounting_code text,
  accountant_remarks text,
  sent_to_accountant_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger sales_invoices_updated_at before update on public.sales_invoices
  for each row execute function public.set_updated_at();

create table public.sales_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.sales_invoices(id),
  position int not null default 0,
  description text not null,
  quantity numeric(14,3) not null default 1 check (quantity > 0),
  unit_price numeric(16,2) not null default 0 check (unit_price >= 0),
  discount numeric(16,2) not null default 0 check (discount >= 0),   -- amount, per line
  tax_rate numeric(6,3) not null default 0 check (tax_rate >= 0),
  tax_code text references public.tax_codes(code),
  tax_amount numeric(16,2) not null default 0,
  line_total numeric(16,2) not null default 0,
  business_unit_id uuid references public.business_units(id)
);
create index sales_invoice_items_invoice_idx on public.sales_invoice_items (invoice_id);

create or replace function public.sales_invoice_item_calc() returns trigger
language plpgsql as $$
declare v_net numeric;
begin
  v_net := round(new.quantity * new.unit_price, 2) - new.discount;
  if v_net < 0 then raise exception 'Discount cannot exceed line amount'; end if;
  new.tax_amount := round(v_net * new.tax_rate / 100, 2);
  new.line_total := v_net + new.tax_amount;
  return new;
end $$;
create trigger sales_invoice_item_calc before insert or update on public.sales_invoice_items
  for each row execute function public.sales_invoice_item_calc();

create or replace function public.recalc_sales_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  inv public.sales_invoices;
  v_paid numeric; v_refunded numeric;
  v_status public.sales_invoice_status;
begin
  update public.sales_invoices s set
    subtotal = coalesce((select sum(round(quantity * unit_price, 2)) from public.sales_invoice_items where invoice_id = s.id), 0),
    discount_total = coalesce((select sum(discount) from public.sales_invoice_items where invoice_id = s.id), 0),
    tax_total = coalesce((select sum(tax_amount) from public.sales_invoice_items where invoice_id = s.id), 0),
    total = coalesce((select sum(line_total) from public.sales_invoice_items where invoice_id = s.id), 0)
  where s.id = p_invoice;
  select * into inv from public.sales_invoices where id = p_invoice;
  select coalesce(sum(amount) filter (where kind = 'payment'), 0), coalesce(sum(amount) filter (where kind = 'refund'), 0)
    into v_paid, v_refunded from public.invoice_payments where invoice_id = p_invoice and not is_void;
  v_status := inv.status;
  if inv.status not in ('draft', 'cancelled') then
    if v_refunded > 0 and v_refunded >= v_paid and v_paid > 0 then v_status := 'refunded';
    elsif v_paid >= inv.total and inv.total > 0 then v_status := 'paid';
    elsif v_paid > 0 then v_status := 'partially_paid';
    else v_status := 'issued';
    end if;
  end if;
  update public.sales_invoices set amount_paid = v_paid, amount_refunded = v_refunded, status = v_status,
    total_myr = round(total * exchange_rate, 2)
  where id = p_invoice;
end $$;

create or replace function public.sales_invoice_items_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.sales_invoices where id = coalesce(new.invoice_id, old.invoice_id) and status <> 'draft') then
    raise exception 'Only draft invoices can be edited. Cancel and re-issue instead.';
  end if;
  perform public.recalc_sales_invoice(coalesce(new.invoice_id, old.invoice_id));
  return null;
end $$;
create trigger sales_invoice_items_after after insert or update or delete on public.sales_invoice_items
  for each row execute function public.sales_invoice_items_after();

create or replace function public.sales_invoices_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.ref_no is null then new.ref_no := public.next_ref('INV', new.invoice_date); end if;
    new.status := 'draft';
    new.einvoice_status := 'not_submitted';
  else
    if old.status = 'cancelled' and new.status = 'cancelled' and
       (new.total, new.customer_name, new.invoice_date) is distinct from (old.total, old.customer_name, old.invoice_date) then
      raise exception 'Cancelled invoices cannot be changed';
    end if;
    if old.status <> 'draft' and (new.customer_name, new.invoice_date, new.currency, new.exchange_rate, new.billing_address)
         is distinct from (old.customer_name, old.invoice_date, old.currency, old.exchange_rate, old.billing_address) then
      raise exception 'Issued invoices cannot be edited. Cancel and re-issue instead.';
    end if;
    -- e-Invoice validation status may only be set by the (future) MyInvois integration using the service role
    if new.einvoice_status is distinct from old.einvoice_status and auth.uid() is not null then
      raise exception 'e-Invoice status can only be updated by the LHDN MyInvois integration';
    end if;
  end if;
  new.total_myr := round(new.total * new.exchange_rate, 2);
  return new;
end $$;
create trigger sales_invoices_before before insert or update on public.sales_invoices
  for each row execute function public.sales_invoices_before();

create or replace function public.issue_sales_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare inv public.sales_invoices;
begin
  if not public.is_finance() then raise exception 'Not authorised'; end if;
  select * into inv from public.sales_invoices where id = p_invoice for update;
  if inv.status <> 'draft' then raise exception 'Invoice already issued'; end if;
  if inv.total <= 0 then raise exception 'Invoice total must be greater than zero'; end if;
  update public.sales_invoices set status = 'issued', issued_at = now() where id = p_invoice;
  perform public.recalc_sales_invoice(p_invoice);
end $$;

create or replace function public.cancel_sales_invoice(p_invoice uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare inv public.sales_invoices;
begin
  if not public.is_finance() then raise exception 'Not authorised'; end if;
  select * into inv from public.sales_invoices where id = p_invoice for update;
  if inv.status = 'cancelled' then raise exception 'Already cancelled'; end if;
  if inv.amount_paid - inv.amount_refunded > 0 then raise exception 'Invoice has payments. Refund them before cancelling.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason'; end if;
  update public.sales_invoices set status = 'cancelled', cancelled_at = now(), cancel_reason = p_reason where id = p_invoice;
end $$;

-- ---------------------------------------------------------------------
-- Revenue / income records (single source for revenue reporting)
-- ---------------------------------------------------------------------
create table public.income_records (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  income_date date not null,
  business_unit_id uuid references public.business_units(id),
  customer_id uuid references public.customers(id),
  customer_name text,
  description text not null,
  currency char(3) not null default 'MYR' references public.currencies(code),
  amount numeric(16,2) not null,             -- negative for refunds
  exchange_rate numeric(18,8) not null default 1 check (exchange_rate > 0),
  amount_myr numeric(16,2) not null default 0,
  gateway_fee numeric(16,2) not null default 0,   -- MYR
  commission numeric(16,2) not null default 0,    -- MYR
  referral_code text,
  order_reference text,
  payment_method text,
  payment_reference text,
  source text not null default 'manual' check (source in ('manual', 'sales_invoice', 'stripe', 'website', 'game', 'api')),
  invoice_id uuid references public.sales_invoices(id),
  invoice_payment_id uuid,
  deposit_account_id uuid references public.financial_accounts(id),
  is_void boolean not null default false,
  void_reason text,
  accounting_status public.accounting_status not null default 'not_sent',
  accounting_code text,
  accountant_remarks text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index income_records_date_idx on public.income_records (income_date);

create or replace function public.income_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.ref_no is null then new.ref_no := public.next_ref('REV', new.income_date); end if;
  if new.currency = 'MYR' then new.exchange_rate := 1; end if;
  new.amount_myr := round(new.amount * new.exchange_rate, 2);
  if tg_op = 'UPDATE' and old.is_void then raise exception 'Void income records cannot be changed'; end if;
  if tg_op = 'UPDATE' and old.accounting_status = 'booked' and (new.amount, new.income_date, new.exchange_rate) is distinct from (old.amount, old.income_date, old.exchange_rate) then
    raise exception 'Booked income records cannot be changed; void and re-enter';
  end if;
  return new;
end $$;
create trigger income_before before insert or update on public.income_records
  for each row execute function public.income_before();

-- Payments received against sales invoices
create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  receipt_no text unique,
  invoice_id uuid not null references public.sales_invoices(id),
  kind text not null default 'payment' check (kind in ('payment', 'refund')),
  payment_date date not null,
  amount numeric(16,2) not null check (amount > 0),   -- invoice currency
  method text,
  reference text,
  deposit_account_id uuid references public.financial_accounts(id),
  gateway_fee numeric(16,2) not null default 0,
  notes text,
  is_void boolean not null default false,
  void_reason text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index invoice_payments_invoice_idx on public.invoice_payments (invoice_id);

create or replace function public.invoice_payments_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.sales_invoices;
begin
  select * into inv from public.sales_invoices where id = new.invoice_id;
  if tg_op = 'INSERT' then
    if inv.status in ('draft', 'cancelled') then raise exception 'Issue the invoice before recording payments'; end if;
    if new.kind = 'payment' and new.amount > inv.total - (inv.amount_paid - inv.amount_refunded) + 0.001 then
      raise exception 'Payment exceeds outstanding balance (%)', inv.total - (inv.amount_paid - inv.amount_refunded);
    end if;
    if new.kind = 'refund' and new.amount > inv.amount_paid - inv.amount_refunded + 0.001 then
      raise exception 'Refund exceeds amount paid';
    end if;
    new.receipt_no := public.next_ref(case when new.kind = 'refund' then 'RFD' else 'RCP' end, new.payment_date);
  else
    if old.is_void then raise exception 'Void payments cannot be changed'; end if;
    if (new.amount, new.payment_date, new.invoice_id, new.kind) is distinct from (old.amount, old.payment_date, old.invoice_id, old.kind) then
      raise exception 'Payments cannot be edited; void and re-enter';
    end if;
  end if;
  return new;
end $$;
create trigger invoice_payments_before before insert or update on public.invoice_payments
  for each row execute function public.invoice_payments_before();

create or replace function public.invoice_payments_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.sales_invoices; v_sign int;
begin
  select * into inv from public.sales_invoices where id = new.invoice_id;
  v_sign := case when new.kind = 'refund' then -1 else 1 end;
  if tg_op = 'INSERT' then
    -- Revenue is recognised once, from the payment (cash basis) — never from both invoice and payment.
    insert into public.income_records (income_date, business_unit_id, customer_id, customer_name, description, currency, amount, exchange_rate,
      gateway_fee, payment_method, payment_reference, source, invoice_id, invoice_payment_id, deposit_account_id, created_by)
    values (new.payment_date, inv.business_unit_id, inv.customer_id, inv.customer_name,
      case when new.kind = 'refund' then 'Refund for ' else 'Payment for ' end || inv.ref_no,
      inv.currency, v_sign * new.amount, inv.exchange_rate, new.gateway_fee, new.method, new.reference,
      'sales_invoice', inv.id, new.id, new.deposit_account_id, new.created_by);
    if new.deposit_account_id is not null then
      insert into public.bank_transactions (account_id, transaction_date, description, direction, amount, reference, source, matched_type, matched_id)
      values (new.deposit_account_id, new.payment_date,
        case when new.kind = 'refund' then 'Refund ' else 'Receipt ' end || new.receipt_no || ' — ' || inv.ref_no || ' ' || inv.customer_name,
        case when new.kind = 'refund' then 'out' else 'in' end, new.amount, new.reference, 'sales_invoice', 'sales_invoice', inv.id);
    end if;
  elsif new.is_void and not old.is_void then
    update public.income_records set is_void = true, void_reason = 'Payment ' || new.receipt_no || ' voided: ' || coalesce(new.void_reason, '')
      where invoice_payment_id = new.id;
    update public.bank_transactions set is_void = true, void_reason = 'Payment voided'
      where source = 'sales_invoice' and matched_id = inv.id and reference is not distinct from new.reference
        and transaction_date = new.payment_date and amount = new.amount and not is_void;
  end if;
  perform public.recalc_sales_invoice(new.invoice_id);
  return null;
end $$;
create trigger invoice_payments_after after insert or update on public.invoice_payments
  for each row execute function public.invoice_payments_after();

-- ---------------------------------------------------------------------
-- Supplier invoices (accounts payable)
-- ---------------------------------------------------------------------
create table public.supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,                      -- internal reference DK-SUP-YYYY-0001
  supplier_name text not null,
  supplier_invoice_number text not null,
  supplier_tin text,
  invoice_date date not null,
  due_date date,
  category_id uuid references public.expense_categories(id),
  description text,
  currency char(3) not null default 'MYR' references public.currencies(code),
  exchange_rate numeric(18,8) not null default 1 check (exchange_rate > 0),
  total_amount numeric(16,2) not null check (total_amount >= 0),
  tax_amount numeric(16,2) not null default 0,
  total_myr numeric(16,2) not null default 0,
  amount_paid numeric(16,2) not null default 0,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partially_paid', 'paid', 'cancelled')),
  payment_reference text,
  expense_id uuid references public.expenses(id),   -- the expense record that recognises this cost (avoids double counting)
  accounting_status public.accounting_status not null default 'not_sent',
  accounting_code text,
  accountant_remarks text,
  sent_to_accountant_at timestamptz,
  cancel_reason text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_name, supplier_invoice_number)
);
create trigger supplier_invoices_updated_at before update on public.supplier_invoices
  for each row execute function public.set_updated_at();
alter table public.expenses add constraint expenses_supplier_invoice_fk foreign key (supplier_invoice_id) references public.supplier_invoices(id);

create or replace function public.supplier_invoices_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.ref_no is null then new.ref_no := public.next_ref('SUP', new.invoice_date); end if;
  if new.currency = 'MYR' then new.exchange_rate := 1; end if;
  new.total_myr := round(new.total_amount * new.exchange_rate, 2);
  if tg_op = 'UPDATE' and old.payment_status = 'cancelled' and new.payment_status = 'cancelled' and new.total_amount <> old.total_amount then
    raise exception 'Cancelled supplier invoices cannot be changed';
  end if;
  if tg_op = 'UPDATE' and old.amount_paid > 0 and (new.total_amount, new.currency) is distinct from (old.total_amount, old.currency) then
    raise exception 'Supplier invoice has payments; amounts cannot be changed';
  end if;
  return new;
end $$;
create trigger supplier_invoices_before before insert or update on public.supplier_invoices
  for each row execute function public.supplier_invoices_before();

create table public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  supplier_invoice_id uuid not null references public.supplier_invoices(id),
  payment_date date not null,
  amount numeric(16,2) not null check (amount > 0),
  method text,
  reference text,
  payment_account_id uuid references public.financial_accounts(id),
  notes text,
  is_void boolean not null default false,
  void_reason text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create or replace function public.supplier_payments_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare si public.supplier_invoices; v_paid numeric;
begin
  select * into si from public.supplier_invoices where id = new.supplier_invoice_id for update;
  if tg_op = 'INSERT' then
    if si.payment_status = 'cancelled' then raise exception 'Supplier invoice is cancelled'; end if;
    if new.amount > si.total_amount - si.amount_paid + 0.001 then
      raise exception 'Payment exceeds outstanding amount (%)', si.total_amount - si.amount_paid;
    end if;
    if new.payment_account_id is not null then
      insert into public.bank_transactions (account_id, transaction_date, description, direction, amount, reference, source, matched_type, matched_id)
      values (new.payment_account_id, new.payment_date, 'Supplier payment ' || si.supplier_name || ' ' || si.supplier_invoice_number,
              'out', new.amount, new.reference, 'supplier_invoice', 'supplier_invoice', si.id);
    end if;
  end if;
  select coalesce(sum(amount), 0) into v_paid from public.supplier_payments where supplier_invoice_id = si.id and not is_void;
  update public.supplier_invoices set amount_paid = v_paid,
    payment_reference = coalesce(new.reference, payment_reference),
    payment_status = case when payment_status = 'cancelled' then 'cancelled'
                          when v_paid >= total_amount and total_amount > 0 then 'paid'
                          when v_paid > 0 then 'partially_paid' else 'unpaid' end
  where id = si.id;
  return null;
end $$;
create trigger supplier_payments_after after insert or update on public.supplier_payments
  for each row execute function public.supplier_payments_after();

-- Company-paid expenses with a payment account post a money-out transaction
create or replace function public.expenses_post_bank() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.funding_source = 'company' and new.payment_account_id is not null and new.status = 'approved'
     and new.supplier_invoice_id is null
     and not exists (select 1 from public.bank_transactions where matched_type = 'expense' and matched_id = new.id and not is_void) then
    insert into public.bank_transactions (account_id, transaction_date, description, direction, amount, reference, source, matched_type, matched_id, created_by)
    select new.payment_account_id, new.transaction_date, 'Expense ' || new.ref_no || ' — ' || new.vendor_name, 'out',
           case when fa.currency = new.currency then new.original_amount else new.amount_myr end,
           coalesce(new.receipt_number, new.invoice_number), 'expense', 'expense', new.id, new.created_by
    from public.financial_accounts fa where fa.id = new.payment_account_id;
  end if;
  if new.status = 'void' and (tg_op = 'UPDATE' and old.status <> 'void') then
    update public.bank_transactions set is_void = true, void_reason = 'Expense voided' where matched_type = 'expense' and matched_id = new.id and source = 'expense';
  end if;
  return null;
end $$;
create trigger expenses_post_bank after insert or update on public.expenses
  for each row execute function public.expenses_post_bank();

-- Keep expenses.receipt_missing in sync with attachments
create or replace function public.attachments_sync_receipt_flag() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.entity_type = 'expense' and new.entity_id is not null then
    update public.expenses e set receipt_missing = not exists (
      select 1 from public.attachments a where a.entity_type = 'expense' and a.entity_id = e.id and a.is_current)
    where e.id = new.entity_id;
  end if;
  if tg_op = 'UPDATE' and old.entity_type = 'expense' and old.entity_id is distinct from new.entity_id then
    update public.expenses e set receipt_missing = not exists (
      select 1 from public.attachments a where a.entity_type = 'expense' and a.entity_id = e.id and a.is_current)
    where e.id = old.entity_id;
  end if;
  return null;
end $$;
create trigger attachments_sync_receipt_flag after insert or update on public.attachments
  for each row execute function public.attachments_sync_receipt_flag();

-- ---------------------------------------------------------------------
-- Audit + no-delete on financial tables
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['expenses', 'claims', 'sales_invoices', 'invoice_payments', 'supplier_invoices', 'supplier_payments',
                           'income_records', 'bank_transactions', 'financial_accounts', 'attachments', 'customers',
                           'expense_categories', 'business_units', 'exchange_rates', 'receipt_scans', 'chart_of_accounts', 'tax_codes']
  loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t || '_audit', t);
  end loop;
  foreach t in array array['expenses', 'claims', 'claim_status_history', 'sales_invoices', 'invoice_payments', 'supplier_invoices',
                           'supplier_payments', 'income_records', 'bank_transactions', 'financial_accounts', 'attachments', 'customers', 'receipt_scans']
  loop
    execute format('create trigger %I before delete on public.%I for each row execute function public.prevent_delete()', t || '_no_delete', t);
  end loop;
end $$;
-- Draft invoice lines may be removed while editing a draft (guarded by sales_invoice_items_after)
create trigger sales_invoice_items_audit after insert or update or delete on public.sales_invoice_items
  for each row execute function public.audit_trigger();
