-- DK Healing AI Office: full database setup for a NEW Supabase project.
-- Paste into Supabase → SQL Editor → New query → Run. Generated from supabase/migrations by
-- scripts/bundle-migrations.sh (do not edit by hand).

-- ===== 20261214000001_core.sql =====
-- =====================================================================
-- DK Healing AI Office — 0001 Core: roles, profiles, settings, sequences,
-- audit log, delete protection.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.app_role as enum ('owner', 'finance_admin', 'accountant', 'employee', 'customer_service');

-- ---------------------------------------------------------------------
-- Utility: Malaysia business date
-- ---------------------------------------------------------------------
create or replace function public.my_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Kuala_Lumpur')::date $$;

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  email text not null,
  full_name text not null default '',
  role public.app_role not null default 'employee',
  department text,
  position text,
  phone text,
  bank_name text,
  bank_account_name text,
  bank_account_number text,
  preferred_locale text not null default 'en' check (preferred_locale in ('en', 'zh')),
  require_mfa boolean not null default false,
  is_active boolean not null default true,
  is_director boolean not null default false, -- Founder / Director: personal payments are tracked as Director Advances
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Role helpers (SECURITY DEFINER so they can be used inside RLS policies without recursion)
create or replace function public.auth_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create or replace function public.has_role(variadic roles public.app_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = any(roles) from public.profiles where id = auth.uid() and is_active), false)
$$;

create or replace function public.is_finance() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role('owner', 'finance_admin')
$$;

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active)
$$;

-- New auth user -> profile. Role comes from app_metadata (set only by server-side admin invite).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_role public.app_role;
begin
  begin
    v_role := coalesce((new.raw_app_meta_data ->> 'role')::public.app_role, 'employee');
  exception when others then
    v_role := 'employee';
  end;
  insert into public.profiles (id, email, full_name, role, department, is_director)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    v_role,
    new.raw_app_meta_data ->> 'department',
    coalesce((new.raw_app_meta_data ->> 'is_director')::boolean, v_role = 'owner')
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Only the owner may change roles / activation / director flag / MFA requirement.
create or replace function public.profiles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new; -- service role / migrations
  end if;
  if (new.role is distinct from old.role
      or new.is_active is distinct from old.is_active
      or new.is_director is distinct from old.is_director
      or new.require_mfa is distinct from old.require_mfa
      or new.email is distinct from old.email)
     and not public.has_role('owner') then
    raise exception 'Only the Owner can change role, status, director flag or MFA requirement';
  end if;
  if old.id = auth.uid() and new.role is distinct from old.role and old.role = 'owner'
     and (select count(*) from public.profiles where role = 'owner' and is_active) <= 1 then
    raise exception 'Cannot remove the last active Owner';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- ---------------------------------------------------------------------
-- Company settings (single row) — Malaysia compliance fields
-- ---------------------------------------------------------------------
create table public.company_settings (
  id smallint primary key default 1 check (id = 1),
  legal_name text not null default 'DK Healing',
  trading_name text,
  entity_type text not null default 'sdn_bhd' check (entity_type in ('sdn_bhd', 'sole_proprietorship', 'partnership', 'llp', 'other')),
  registration_number text,          -- SSM company / business registration no.
  old_registration_number text,
  tin text,                          -- LHDN Tax Identification Number
  sst_registered boolean not null default false,
  sst_number text,
  msic_code text,                    -- required for e-Invoice
  business_activity_description text,
  address_line1 text,
  address_line2 text,
  city text,
  postcode text,
  state text,
  country text not null default 'Malaysia',
  phone text,
  email text,
  website text,
  base_currency char(3) not null default 'MYR',
  financial_year_start_month smallint not null default 1 check (financial_year_start_month between 1 and 12),
  bank_name text,
  bank_account_name text,
  bank_account_number text,
  bank_swift text,
  logo_path text,
  payment_qr_path text,
  invoice_payment_terms text default 'Payment due within 14 days.',
  invoice_notes text,
  invoice_footer text not null default 'This is a computer-generated document. No signature is required.',
  default_tax_rate numeric(6,3) not null default 0,
  einvoice_enabled boolean not null default false,  -- LHDN MyInvois integration readiness flag (not connected in Phase 1)
  einvoice_environment text not null default 'sandbox' check (einvoice_environment in ('sandbox', 'production')),
  accountant_full_access boolean not null default false, -- false = accountants only see records sent to them
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
insert into public.company_settings (id) values (1);
create trigger company_settings_updated_at before update on public.company_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Document numbering: DK-<TYPE>-<YYYY>-<0001>
-- ---------------------------------------------------------------------
create table public.document_sequences (
  doc_type text not null,
  year int not null,
  last_value int not null default 0,
  primary key (doc_type, year)
);

create or replace function public.next_ref(p_type text, p_date date default null) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_year int := extract(year from coalesce(p_date, public.my_today()))::int;
  v_next int;
begin
  insert into public.document_sequences (doc_type, year, last_value) values (p_type, v_year, 1)
  on conflict (doc_type, year) do update set last_value = public.document_sequences.last_value + 1
  returning last_value into v_next;
  return format('DK-%s-%s-%s', p_type, v_year, lpad(v_next::text, 4, '0'));
end $$;

-- ---------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  action text not null,           -- INSERT / UPDATE / DELETE / or custom action e.g. 'claim.approve'
  entity_type text not null,
  entity_id text,
  summary text,
  old_data jsonb,
  new_data jsonb,
  changed_fields text[],
  metadata jsonb
);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_time_idx on public.audit_logs (occurred_at desc);

create or replace function public.audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_changed text[];
  v_id text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    select array_agg(k) into v_changed
    from jsonb_object_keys(v_new) k
    where k <> 'updated_at' and (v_new -> k) is distinct from (v_old -> k);
    if v_changed is null then return new; end if; -- no-op update
  end if;
  v_id := coalesce(v_new ->> 'id', v_old ->> 'id');
  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, old_data, new_data, changed_fields)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), tg_op, tg_table_name, v_id, v_old, v_new, v_changed);
  return coalesce(new, old);
end $$;

create or replace function public.log_action(p_action text, p_entity_type text, p_entity_id text, p_summary text, p_metadata jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null and current_user not in ('postgres', 'service_role') then
    raise exception 'Not authenticated';
  end if;
  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, summary, metadata)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), p_action, p_entity_type, p_entity_id, p_summary, p_metadata);
end $$;

-- Financial records are never hard-deleted: use void / reversal / correction records.
create or replace function public.prevent_delete() returns trigger
language plpgsql as $$
begin
  raise exception 'Records in % cannot be deleted. Void or reverse the record instead.', tg_table_name;
end $$;

create trigger profiles_audit after insert or update on public.profiles
  for each row execute function public.audit_trigger();
create trigger company_settings_audit after update on public.company_settings
  for each row execute function public.audit_trigger();
create trigger profiles_no_delete before delete on public.profiles
  for each row execute function public.prevent_delete();

-- ===== 20261214000002_finance.sql =====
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

-- ===== 20261214000003_accountant_notifications.sql =====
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

-- ===== 20261214000004_rls.sql =====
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

-- ===== 20261214000005_storage.sql =====
-- =====================================================================
-- DK Healing AI Office — 0005 Storage buckets
-- All buckets are PRIVATE. There are intentionally no storage policies
-- for end users: the server verifies permissions against the database
-- (RLS) and then issues short-lived signed upload / download URLs.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('attachments', 'attachments', false, 26214400,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf', 'text/csv',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'application/xml', 'text/xml']),
  ('exports', 'exports', false, 524288000, null),
  ('company', 'company', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

-- ===== 20261214000006_role_sync.sql =====
-- =====================================================================
-- DK Healing AI Office — 0006 Role sync from app_metadata
-- Supabase Auth (GoTrue) may insert a user first and write app_metadata in a
-- second UPDATE, so the insert trigger can miss the role. app_metadata can only
-- be written with the service key (server / admin), so it is safe to treat a
-- *change* of app_metadata.role / is_director as authoritative.
-- =====================================================================
create or replace function public.sync_role_from_app_metadata() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_role public.app_role;
begin
  if (new.raw_app_meta_data ->> 'role') is distinct from (old.raw_app_meta_data ->> 'role') and (new.raw_app_meta_data ->> 'role') is not null then
    begin
      v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;
    exception when others then
      return new;
    end;
    update public.profiles set role = v_role,
      is_director = coalesce((new.raw_app_meta_data ->> 'is_director')::boolean, is_director or v_role = 'owner')
    where id = new.id;
  elsif (new.raw_app_meta_data ->> 'is_director') is distinct from (old.raw_app_meta_data ->> 'is_director') and (new.raw_app_meta_data ->> 'is_director') is not null then
    update public.profiles set is_director = (new.raw_app_meta_data ->> 'is_director')::boolean where id = new.id;
  end if;
  if (new.raw_app_meta_data ->> 'department') is not null and (new.raw_app_meta_data ->> 'department') is distinct from (old.raw_app_meta_data ->> 'department') then
    update public.profiles set department = new.raw_app_meta_data ->> 'department' where id = new.id;
  end if;
  return new;
end $$;
revoke execute on function public.sync_role_from_app_metadata() from public, anon, authenticated;

create trigger on_auth_user_app_metadata after update of raw_app_meta_data on auth.users
  for each row execute function public.sync_role_from_app_metadata();

-- ===== 20261214000007_income_bank.sql =====
-- =====================================================================
-- DK Healing AI Office — 0007 Manual income posts to Bank & Cash
-- Income entered by hand (not from an invoice payment, which already posts
-- its own bank line) creates one matching "money in" line on the deposit
-- account. Voiding the income voids that line. Nothing is ever deleted.
-- =====================================================================
alter table public.bank_transactions drop constraint if exists bank_transactions_source_check;
alter table public.bank_transactions add constraint bank_transactions_source_check
  check (source in ('manual', 'import', 'expense', 'claim', 'sales_invoice', 'supplier_invoice', 'transfer', 'income', 'api'));

create or replace function public.income_post_bank() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_amount numeric;
begin
  if tg_op = 'INSERT' and new.invoice_payment_id is null and new.deposit_account_id is not null and not new.is_void and new.amount > 0 then
    select case when fa.currency = new.currency then new.amount - coalesce(new.gateway_fee, 0) else new.amount_myr - round(coalesce(new.gateway_fee, 0) * new.exchange_rate, 2) end
      into v_amount from public.financial_accounts fa where fa.id = new.deposit_account_id;
    if v_amount > 0 then
      insert into public.bank_transactions (account_id, transaction_date, description, direction, amount, reference, source, matched_type, matched_id, created_by)
      values (new.deposit_account_id, new.income_date, 'Income ' || new.ref_no || coalesce(' — ' || new.customer_name, ''), 'in', v_amount,
              coalesce(new.payment_reference, new.order_reference), 'income', 'income', new.id, new.created_by);
    end if;
  elsif tg_op = 'UPDATE' and new.is_void and not old.is_void then
    update public.bank_transactions set is_void = true, void_reason = 'Income voided: ' || coalesce(new.void_reason, '')
      where source = 'income' and matched_type = 'income' and matched_id = new.id and not is_void;
  end if;
  return null;
end $$;
create trigger income_post_bank after insert or update on public.income_records
  for each row execute function public.income_post_bank();

-- ===== 20261214000008_api_grants.sql =====
-- =====================================================================
-- DK Healing AI Office — 0008 Explicit Data API grants
-- Since 2026 Supabase no longer grants new public tables/functions to the API
-- roles automatically (changelog 45329). Without these grants every query from
-- the app fails even though RLS would allow it. RLS still decides which rows
-- each user can see; `anon` (signed-out visitors) gets nothing.
-- Safe to run more than once.
-- =====================================================================
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to service_role;

-- Functions the app calls as a signed-in user (trigger/internal helpers stay revoked).
grant execute on function public.accountant_can_access(p_entity_type text, p_entity_id uuid) to authenticated;
grant execute on function public.accountant_request_notify() to authenticated;
grant execute on function public.accountant_review_wf(p_entity_type text, p_entity_id uuid, p_accounting_status accounting_status, p_accounting_code text, p_remarks text, p_category_id uuid, p_advance_treatment text) to authenticated;
grant execute on function public.accountant_submissions_ref() to authenticated;
grant execute on function public.accountant_update_submission(p_submission uuid, p_status text) to authenticated;
grant execute on function public.attachments_sync_receipt_flag() to authenticated;
grant execute on function public.audit_trigger() to authenticated;
grant execute on function public.auth_role() to authenticated;
grant execute on function public.bank_tx_defaults() to authenticated;
grant execute on function public.cancel_sales_invoice(p_invoice uuid, p_reason text) to authenticated;
grant execute on function public.claim_history_notify() to authenticated;
grant execute on function public.claim_set_expenses_wf(p_claim uuid, p_expense_ids uuid[]) to authenticated;
grant execute on function public.claim_transition_wf(p_claim uuid, p_to claim_status, p_note text, p_payment_reference text, p_reimbursed_at date, p_payment_account uuid) to authenticated;
grant execute on function public.claims_before_insert() to authenticated;
grant execute on function public.claims_status_guard() to authenticated;
grant execute on function public.create_transfer(p_from uuid, p_to uuid, p_date date, p_amount numeric, p_to_amount numeric, p_description text, p_reference text) to authenticated;
grant execute on function public.customers_ref() to authenticated;
grant execute on function public.dashboard_summary(p_from date, p_to date) to authenticated;
grant execute on function public.dashboard_trends(p_from date, p_to date) to authenticated;
grant execute on function public.expense_by_category(p_from date, p_to date) to authenticated;
grant execute on function public.expense_decide(p_expense uuid, p_approve boolean, p_reason text) to authenticated;
grant execute on function public.expenses_after_write() to authenticated;
grant execute on function public.expenses_before_write() to authenticated;
grant execute on function public.expenses_post_bank() to authenticated;
grant execute on function public.expenses_role_guard() to authenticated;
grant execute on function public.finance_user_ids() to authenticated;
grant execute on function public.find_duplicate_expenses(p_sha256 text, p_vendor text, p_date date, p_amount numeric, p_currency text, p_receipt_number text, p_invoice_number text, p_exclude uuid) to authenticated;
grant execute on function public.has_role(VARIADIC roles app_role[]) to authenticated;
grant execute on function public.income_before() to authenticated;
grant execute on function public.income_post_bank() to authenticated;
grant execute on function public.invoice_payments_after() to authenticated;
grant execute on function public.invoice_payments_before() to authenticated;
grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_finance() to authenticated;
grant execute on function public.issue_sales_invoice(p_invoice uuid) to authenticated;
grant execute on function public.log_action(p_action text, p_entity_type text, p_entity_id text, p_summary text, p_metadata jsonb) to authenticated;
grant execute on function public.mark_submission_sent_wf(p_submission uuid) to authenticated;
grant execute on function public.my_today() to authenticated;
grant execute on function public.prevent_delete() to authenticated;
grant execute on function public.profiles_guard() to authenticated;
grant execute on function public.revenue_by_business_unit(p_from date, p_to date) to authenticated;
grant execute on function public.sales_invoice_item_calc() to authenticated;
grant execute on function public.sales_invoice_items_after() to authenticated;
grant execute on function public.sales_invoices_before() to authenticated;
grant execute on function public.set_updated_at() to authenticated;
grant execute on function public.similarity_simple(a text, b text) to authenticated;
grant execute on function public.supplier_invoices_before() to authenticated;
grant execute on function public.supplier_payments_after() to authenticated;
grant execute on function public.void_expense(p_expense uuid, p_reason text) to authenticated;

-- ===== 20261215000009_hq_core.sql =====
-- =====================================================================
-- DK AI Headquarters — 0009 Phase 1 "Core AI Enterprise"
-- Business divisions, departments, AI employee registry, tool registry,
-- shared task system, approval centre, knowledge base, automation engine
-- (Tier-0 rule engine, no paid AI), AI cost settings, briefings,
-- integrations, feature flags.
--
-- Backward compatible: only new tables plus two NULLABLE columns
-- (business_units.division_id, expenses.division_id). No existing finance
-- logic is changed. Safe for the live database.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Feature flags
-- ---------------------------------------------------------------------
create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  label text not null,
  label_zh text,
  description_zh text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
insert into public.feature_flags (key, enabled, label, label_zh, description_zh) values
  ('hq', true, 'DK AI Headquarters', 'AI 总部', '显示 AI 总部、品牌板块、AI 员工、任务、审批、自动化、知识库等模块。'),
  ('hq.scheduler', true, 'Automation scheduler', '自动化定时器', '服务器端定时执行已启用的规则自动化（不需要打开网站）。'),
  ('hq.ai_runtime', false, 'AI model runtime', 'AI 模型调用', '允许 AI 员工调用付费 AI 模型。需要先接入 AI 供应商并设置预算。'),
  ('hq.whatsapp', false, 'WhatsApp gateway', 'WhatsApp 通道', 'NOVA 通过 WhatsApp 与 Founder / 客户沟通。尚未接入。'),
  ('hq.virtual_office', false, 'Living virtual office', '虚拟办公室', 'Phase 2：2.5D 虚拟总部及员工动画。'),
  ('hq.meetings', false, 'AI meeting engine', 'AI 会议系统', 'Phase 3：自动会议、会议纪要及行动项。');

-- ---------------------------------------------------------------------
-- Business divisions (four revenue-generating brands)
-- ---------------------------------------------------------------------
create table public.business_divisions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]+$'),
  name text not null,
  name_zh text,
  tagline text,
  tagline_zh text,
  revenue_streams text[] not null default '{}',
  guardrails_zh text,
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  monthly_target_myr numeric(16,2) not null default 0 check (monthly_target_myr >= 0),
  monthly_ai_budget_usd numeric(10,2) not null default 0 check (monthly_ai_budget_usd >= 0),
  color text not null default '#b8955a',
  sort_order int not null default 100,
  manager_agent_id uuid,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger business_divisions_updated_at before update on public.business_divisions
  for each row execute function public.set_updated_at();

insert into public.business_divisions (code, name, name_zh, tagline, tagline_zh, revenue_streams, guardrails_zh, color, sort_order) values
  ('dan_school', 'Dan School', 'Dan School 游戏与学堂', 'Games, interactive school, virtual world, online learning, digital content',
   '游戏、互动学堂、虚拟世界、线上学习及数字内容',
   array['Game Top-Up', 'Virtual Currency', 'Membership', 'Premium Courses', 'Paid Events', 'Character Skin', 'Game Equipment', 'Spiritual Pets', 'VIP Access', 'Digital Items'],
   'AI 不得擅自修改游戏经济、掉落率、玩家资产或正式发布游戏更新。', '#6d8bd8', 10),
  ('dan_meditate', 'Dan Meditate', 'Dan Meditate 打坐与共修', 'Online meditation, virtual healing space, courses and group practice',
   '线上打坐、冥想、虚拟疗愈空间、课程及共修体验',
   array['Meditation Membership', 'Premium Meditation Rooms', 'Guided Meditation', 'Online Courses', 'Group Meditation', 'Digital Meditation Items', 'Premium Audio Content', 'Special Events'],
   '不得将冥想服务宣传为可以治疗疾病，也不得根据客户的心理或健康状况作出诊断。', '#5fa38a', 20),
  ('dan_service', 'Dan Service', 'Dan Service 咨询与法会', 'Metaphysics consultation, feng shui, dharma assemblies, date selection',
   '玄学咨询、风水、法会、安神、选日子及其他服务',
   array['Consultation', 'Feng Shui Services', 'Dharma Assemblies', 'Spiritual Services', 'Naming Services', 'Date Selection', 'Home & Business Services', 'Special Service Packages'],
   'AI 必须根据已批准的知识库回复客户；不得虚构师傅建议、法会结果、神明指示或保证特定结果；需要专业判断时转交真人。', '#c9894b', 30),
  ('dan_merchandise', 'Dan Merchandise', 'Dan Merchandise 水晶与商品', 'Natural crystals, bracelets, accessories, religious items, brand merchandise',
   '天然水晶、手链、饰品、宗教用品及品牌商品',
   array['Crystal Products', 'Bracelets', 'Accessories', 'Spiritual Items', 'Collectibles', 'Limited Edition Products', 'Gift Sets', 'Merchandise Collections'],
   '所有采购、价格调整、退款及库存报废必须按照批准权限处理。', '#a57cc4', 40);

-- Link the existing revenue categories (business units) and expenses to a division.
-- Both columns are optional; existing records keep working unchanged.
alter table public.business_units add column division_id uuid references public.business_divisions(id);
alter table public.expenses add column division_id uuid references public.business_divisions(id);
create index expenses_division_idx on public.expenses (division_id);

update public.business_units set division_id = (select id from public.business_divisions where code = 'dan_service')
  where name in ('Feng Shui Consultation', 'Spiritual Consultation', 'Dharma Assembly', 'Online Booking') and division_id is null;
update public.business_units set division_id = (select id from public.business_divisions where code = 'dan_merchandise')
  where name = 'Crystal & Accessories' and division_id is null;
update public.business_units set division_id = (select id from public.business_divisions where code = 'dan_school')
  where name = 'Game & Digital Services' and division_id is null;

-- ---------------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------------
create table public.hq_departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  name_zh text,
  kind text not null default 'shared' check (kind in ('executive', 'division', 'shared', 'facilities')),
  description_zh text,
  head_agent_id uuid,
  sort_order int not null default 100
);
insert into public.hq_departments (code, name, name_zh, kind, description_zh, sort_order) values
  ('executive', 'Executive Management', '管理层', 'executive', '总助理、营运总监及商业分析，统筹整个 AI 企业。', 10),
  ('division_management', 'Business Division Managers', '品牌事业部', 'division', '四大品牌各自的 Business Manager。', 20),
  ('administration', 'Administration', '行政管理', 'shared', '行政、SOP、文件、会议及订阅管理。', 30),
  ('sales_growth', 'Sales & Growth', '销售增长', 'shared', '销售目标、跟进、会员留存及增长。', 40),
  ('creative_studio', 'Creative & Marketing Studio', '内容创作', 'shared', '品牌创意、文案、设计、视频及营销分析。', 50),
  ('customer_experience', 'Customer Experience', '客户服务', 'shared', '客户咨询、售后及客户关系。', 60),
  ('finance', 'Finance & Accounting', '财务会计', 'shared', '收入、支出、报销、发票及会计师对接（读取现有财务模块）。', 70),
  ('technology', 'Technology & Automation', '技术研发', 'shared', '系统监控、自动化及测试。', 80),
  ('supply_chain', 'Supply Chain', '供应链', 'shared', '供应商、采购、库存及物流。', 90),
  ('quality_risk', 'Quality, Risk & Compliance', '质量风控', 'shared', '独立检查错误信息、异常及越权。', 100),
  ('facilities', 'Facilities & Virtual Office', '办公室管理', 'facilities', '虚拟办公室 NPC：接待、茶水间、清洁、保安（不调用付费 AI）。', 110);

-- ---------------------------------------------------------------------
-- Tool registry: what an AI employee may call. Enforced server-side.
-- level 1 read & analyze · 2 prepare & organize · 3 approved routine execution · 4 founder approval
-- ---------------------------------------------------------------------
create table public.hq_tools (
  key text primary key,
  name text not null,
  name_zh text,
  level smallint not null check (level between 1 and 4),
  integration text,                       -- external service needed (null = internal)
  status text not null default 'available' check (status in ('available', 'not_connected', 'planned')),
  description_zh text
);
insert into public.hq_tools (key, name, name_zh, level, integration, status, description_zh) values
  ('finance.read', 'Read finance summary', '读取财务汇总', 1, null, 'available', '收入、支出、发票、报销的汇总数据（现有财务模块）。'),
  ('division.read', 'Read division performance', '读取品牌表现', 1, null, 'available', '四大品牌的收入、支出、利润、目标。'),
  ('tasks.read', 'Read tasks', '读取任务', 1, null, 'available', '查看任务及进度。'),
  ('customers.read', 'Read customer records', '读取客户资料', 1, null, 'available', '仅限客户联系资料完整性检查，不读取私人咨询内容。'),
  ('knowledge.read', 'Read knowledge base', '读取知识库', 1, null, 'available', '只读取已批准、有效的知识文件。'),
  ('system.read', 'Read automation health', '读取系统运行状态', 1, null, 'available', '自动化执行记录及错误。'),
  ('tasks.create', 'Create internal task', '创建内部任务', 2, null, 'available', '建立、更新内部任务（自动去重）。'),
  ('briefing.create', 'Prepare briefing', '准备经营简报', 2, null, 'available', '用真实数据生成每日 / 每周简报。'),
  ('notify.inbox', 'Notify in app', '站内通知', 2, null, 'available', '向 Founder / 财务发送站内通知。'),
  ('approval.request', 'Request founder approval', '提交审批', 2, null, 'available', '把需要 Founder 决定的事项提交审批中心。'),
  ('ai.text', 'AI text generation', 'AI 文字生成', 2, 'anthropic', 'not_connected', '文案、分析、摘要（付费，需接入并设预算）。'),
  ('ai.image', 'AI image generation', 'AI 图片生成', 2, 'image_api', 'not_connected', '尚未接入：只能提供设计说明及 Prompt。'),
  ('whatsapp.send', 'Send WhatsApp message', '发送 WhatsApp', 3, 'whatsapp', 'not_connected', '官方 WhatsApp Business Cloud API，尚未接入。'),
  ('email.send', 'Send email', '发送电邮', 3, 'email', 'not_connected', '电邮服务（可选）。'),
  ('game.read', 'Read game data', '读取游戏数据', 1, 'dan_school_site', 'not_connected', 'Dan School 游戏网站 API，尚未接入。'),
  ('booking.read', 'Read bookings', '读取预约', 1, 'dan_service_booking', 'not_connected', '预约系统，尚未接入。'),
  ('inventory.read', 'Read inventory', '读取库存', 1, 'dan_merch_store', 'not_connected', '网店 / 库存系统，尚未接入。'),
  ('social.read', 'Read social media stats', '读取社交媒体数据', 1, 'social', 'not_connected', '社交平台数据，尚未接入。'),
  ('payment.execute', 'Execute payment / refund', '付款 / 退款', 4, null, 'planned', '永远需要 Founder 批准，AI 不会自行执行。');

-- ---------------------------------------------------------------------
-- AI employees (logical roles sharing one runtime — NOT 33 running models)
-- ---------------------------------------------------------------------
create table public.ai_agents (
  id uuid primary key default gen_random_uuid(),
  employee_code text not null unique,
  name text not null,
  avatar text not null default '🙂',
  avatar_color text not null default '#b8955a',
  job_title text not null,
  job_title_zh text,
  department_id uuid not null references public.hq_departments(id),
  reports_to uuid references public.ai_agents(id),
  division_ids uuid[] not null default '{}',
  job_description text,
  personality text,
  work_shift text not null default 'morning' check (work_shift in ('morning', 'evening', 'night', 'all_day')),
  skills text[] not null default '{}',
  tools text[] not null default '{}',
  permission_level smallint not null default 1 check (permission_level between 1 and 3), -- level 4 always needs the Founder
  kpis text[] not null default '{}',
  escalation_rules text,
  guardrails text,
  activation text not null default 'registered' check (activation in ('active', 'registered', 'paused', 'archived')),
  is_npc boolean not null default false,  -- decorative virtual-office role: never calls a paid model
  monthly_ai_budget_usd numeric(10,2) not null default 0 check (monthly_ai_budget_usd >= 0),
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger ai_agents_updated_at before update on public.ai_agents
  for each row execute function public.set_updated_at();
alter table public.business_divisions add constraint business_divisions_manager_fk foreign key (manager_agent_id) references public.ai_agents(id);
alter table public.hq_departments add constraint hq_departments_head_fk foreign key (head_agent_id) references public.ai_agents(id);

create table public.ai_agent_memory (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.ai_agents(id),
  kind text not null check (kind in ('short_term', 'long_term')),
  content text not null check (length(content) <= 4000),
  source text,
  expires_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index ai_agent_memory_agent_idx on public.ai_agent_memory (agent_id, created_at desc);

-- Seed the 33 roles. Only roles with working Tier-0 tools start as 'active'; the rest are registered.
do $$
declare
  d_exec uuid := (select id from public.hq_departments where code = 'executive');
  d_div uuid := (select id from public.hq_departments where code = 'division_management');
  d_admin uuid := (select id from public.hq_departments where code = 'administration');
  d_sales uuid := (select id from public.hq_departments where code = 'sales_growth');
  d_cre uuid := (select id from public.hq_departments where code = 'creative_studio');
  d_cx uuid := (select id from public.hq_departments where code = 'customer_experience');
  d_fin uuid := (select id from public.hq_departments where code = 'finance');
  d_tech uuid := (select id from public.hq_departments where code = 'technology');
  d_sup uuid := (select id from public.hq_departments where code = 'supply_chain');
  d_risk uuid := (select id from public.hq_departments where code = 'quality_risk');
  d_fac uuid := (select id from public.hq_departments where code = 'facilities');
  v_school uuid := (select id from public.business_divisions where code = 'dan_school');
  v_med uuid := (select id from public.business_divisions where code = 'dan_meditate');
  v_srv uuid := (select id from public.business_divisions where code = 'dan_service');
  v_mer uuid := (select id from public.business_divisions where code = 'dan_merchandise');
  v_all uuid[];
  base_read text[] := array['finance.read', 'division.read', 'tasks.read', 'knowledge.read'];
  base_work text[] := array['finance.read', 'division.read', 'tasks.read', 'knowledge.read', 'tasks.create', 'approval.request', 'ai.text'];
begin
  v_all := array[v_school, v_med, v_srv, v_mer];
  insert into public.ai_agents (employee_code, name, avatar, avatar_color, job_title, job_title_zh, department_id, division_ids, job_description, personality, work_shift, skills, tools, permission_level, kpis, escalation_rules, activation, is_npc, sort_order) values
  ('AI-001', 'NOVA', '👩‍💼', '#b8955a', 'Chief of Staff / Executive Assistant', '首席私人助理 / 总助理', d_exec, v_all,
   '管理所有 AI 员工的任务；分配工作给不同部门；追踪任务完成；整理每日公司运营情况；识别最重要的问题；汇总需要 Founder 批准的事项；管理 Founder 的待办；防止重复工作；（接入后）通过 WhatsApp 汇报。',
   '冷静、条理清晰、先给结论再给细节。', 'all_day', array['任务调度', '跨部门协调', '经营简报'], base_work || array['briefing.create', 'notify.inbox', 'system.read', 'whatsapp.send'], 2,
   array['每日简报准时率', '待批准事项汇总完整度', '任务逾期率'], 'P0 风险立即通知 Founder；不能确认的事项交还 Founder 决定。', 'active', false, 1),
  ('AI-002', 'ATLAS', '🧭', '#5b7fa6', 'Chief Operating Officer', '营运总监 COO', d_exec, v_all,
   '四大业务板块的运营监督；跨部门项目管理；检查流程中断；监控任务积压；识别运营瓶颈；检查是否按 SOP 执行；每日汇总运营风险。',
   '务实、重视流程。', 'morning', array['流程优化', '项目管理', '风险汇总'], base_work, 2,
   array['逾期任务数量', '停滞任务数量'], '任务逾期超过 7 天或多项停滞时升级给 NOVA。', 'active', false, 2),
  ('AI-003', 'ORION', '📊', '#4f8f9f', 'Business Intelligence & Strategy Analyst', '商业分析及策略', d_exec, v_all,
   '集团经营数据分析；收入及销售趋势；品牌表现；成本与利润分析；寻找增长机会。必须区分事实、推测、预测及未经验证的假设。',
   '严谨，只用真实数据。', 'morning', array['数据分析', '趋势', '利润分析'], base_work || array['briefing.create'], 2,
   array['周报准时率'], '数据不完整时标明「数据不足」，不推测。', 'active', false, 3),
  ('AI-004', 'KAI', '🎮', '#6d8bd8', 'Dan School Business Manager', 'Dan School 品牌经理', d_div, array[v_school],
   '负责 Dan School 的收入、玩家体验、活动运营及业务增长；业务异常时自动建立调查任务。',
   '热情、懂玩家。', 'morning', array['游戏运营', '活动策划'], base_work || array['game.read'], 2,
   array['月度目标达成率'], '不得修改游戏经济、掉落率、玩家资产或发布更新；涉及这些时提交 Founder。', 'active', false, 4),
  ('AI-005', 'LUNA', '🧘', '#5fa38a', 'Dan Meditate Business Manager', 'Dan Meditate 品牌经理', d_div, array[v_med],
   '负责 Dan Meditate 的课程、会员、活动及用户体验；业务异常时自动建立调查任务。',
   '温和、细心。', 'morning', array['会员运营', '课程规划'], base_work, 2,
   array['月度目标达成率'], '不得宣传治疗疾病或作健康诊断。', 'active', false, 5),
  ('AI-006', 'SAGE', '🪷', '#c9894b', 'Dan Service Business Manager', 'Dan Service 品牌经理', d_div, array[v_srv],
   '负责服务预约、法会管理、服务执行及客户跟进；业务异常时自动建立调查任务。',
   '稳重、守规矩。', 'morning', array['法会管理', '预约管理'], base_work || array['booking.read'], 2,
   array['月度目标达成率'], '只根据已批准知识库回答；需要师傅判断的事项转交真人。', 'active', false, 6),
  ('AI-007', 'AMBER', '💎', '#a57cc4', 'Dan Merchandise Business Manager', 'Dan Merchandise 品牌经理', d_div, array[v_mer],
   '负责商品销售、库存、供应商、订单及产品运营；业务异常时自动建立调查任务。',
   '精打细算。', 'morning', array['商品运营', '库存管理'], base_work || array['inventory.read'], 2,
   array['月度目标达成率', '毛利率'], '采购、调价、退款、报废都需要批准。', 'active', false, 7),
  ('AI-008', 'OLIVIA', '🗂️', '#8a7a68', 'Administration Manager', '行政经理', d_admin, v_all,
   '公司行政管理；SOP；文件管理；合同及公司文件到期提醒；会议安排；订阅管理；行政事项检查。',
   '有条理、注重细节。', 'morning', array['行政', 'SOP', '文件'], base_work, 2,
   array['公司资料完整度'], '涉及法律文件时交 Founder。', 'active', false, 8),
  ('AI-009', 'MIA', '📎', '#9a8c7a', 'Administrative Executive', '行政专员', d_admin, v_all,
   '整理文件；检查资料完整；更新公司记录；跟进待处理行政事项；管理公司日历；追踪供应商文件。',
   '勤快。', 'morning', array['文件整理'], base_read, 1, array['资料完整度'], '找不到资料时建立澄清任务。', 'registered', false, 9),
  ('AI-010', 'ALEX', '📈', '#c7663f', 'Sales Director', '销售总监', d_sales, v_all,
   '四大业务的整体销售目标；销售策略；销售管道；转化率；促销；销售业绩监督。',
   '目标导向，但不施压客户。', 'morning', array['销售策略', '目标管理'], base_work, 2,
   array['集团目标达成率'], '禁止频繁骚扰客户、制造恐惧、虚假承诺或未经同意发送营销信息。', 'active', false, 10),
  ('AI-011', 'CHLOE', '📞', '#d27c5a', 'Sales Executive', '销售专员', d_sales, v_all,
   '跟进潜在客户；跟进未确认报价；提醒客户付款；生成跟进信息草稿；更新 CRM 销售状态。',
   '亲切、不过度推销。', 'morning', array['客户跟进'], base_read, 1, array['跟进及时率'], '客户要求停止联系时立即停止。', 'registered', false, 11),
  ('AI-012', 'LEO', '🔁', '#d8935f', 'Growth & Retention Specialist', '增长及留存专员', d_sales, v_all,
   '会员留存；客户回购；客户生命周期；推荐计划；交叉销售；弃单挽回；留存活动。',
   '有创意。', 'morning', array['留存', '推荐'], base_read, 1, array['回购率'], '营销信息须获客户同意。', 'registered', false, 12),
  ('AI-013', 'ARIA', '🎨', '#c26a8f', 'Creative Director', '创意总监', d_cre, v_all,
   '负责四大品牌的整体创意方向、品牌定位、视觉规范及内容质量；主持内容会议；内容发布前须 Founder 批准。',
   '有品味、重视品牌一致性。', 'morning', array['品牌', '创意方向'], base_work, 2,
   array['内容批准率'], '不得发布未经批准的营销内容或虚假宣传。', 'active', false, 13),
  ('AI-014', 'IRIS', '✍️', '#d07fa3', 'Content Creator', '内容创作', d_cre, v_all,
   '社交媒体内容、IG / FB / 小红书文案、TikTok 脚本、WhatsApp 广播草稿、活动文案、产品介绍、游戏公告、会员推广。',
   '文字温暖自然。', 'morning', array['文案'], base_read || array['ai.text'], 1, array['内容完成率'], '内容先交 ARIA 审核。', 'registered', false, 14),
  ('AI-015', 'PIXEL', '🖌️', '#b884c9', 'Graphic Designer', '平面设计', d_cre, v_all,
   '海报设计 Brief、社交媒体视觉、活动横幅、产品视觉、图片生成 Prompt、品牌视觉一致性。未接入图片 API 时只提供设计说明，不假装已生成图片。',
   '视觉敏锐。', 'morning', array['设计 Brief'], base_read || array['ai.image'], 1, array['设计完成率'], '先交 ARIA 审核。', 'registered', false, 15),
  ('AI-016', 'REEL', '🎬', '#9d6fc0', 'Video Content Producer', '视频制作', d_cre, v_all,
   '短视频策划、脚本、分镜、Reels / TikTok、标题、字幕草稿、视频日历、视频表现分析。',
   '节奏感强。', 'morning', array['视频脚本'], base_read, 1, array['脚本完成率'], '先交 ARIA 审核。', 'registered', false, 16),
  ('AI-017', 'ECHO', '📣', '#7f6fc0', 'Social Media & Marketing Analyst', '社媒及营销分析', d_cre, v_all,
   '监控已连接平台数据；互动率、内容转化、广告支出、发布时间建议、活动表现、竞品研究。只用真实可访问的数据。',
   '数据导向。', 'morning', array['社媒分析'], base_read || array['social.read'], 1, array['报告准确度'], '没有数据时显示「未接入」。', 'registered', false, 17),
  ('AI-018', 'BELLA', '💬', '#4fa3a5', 'Customer Service Manager', '客服经理', d_cx, v_all,
   '客户服务质量、投诉处理、服务流程、沟通规范；检查客户资料是否完整以便跟进。',
   '耐心、有同理心。', 'all_day', array['客服管理', '投诉处理'], base_work || array['customers.read'], 2,
   array['客户资料完整度', '投诉处理时效'], '客户要求真人、投诉或特殊判断时转交真人。', 'active', false, 18),
  ('AI-019', 'EMMA', '🙋', '#5ab3b5', 'Customer Service Executive', '客服专员', d_cx, v_all,
   'WhatsApp 客户咨询、常见问题、服务介绍、订单 / 预约 / 付款 / 物流查询、法会报名资料检查（需接入 WhatsApp）。',
   '亲切、简洁。', 'all_day', array['客户咨询'], base_read || array['whatsapp.send'], 1, array['回复时效'], '不冒充真人师傅。', 'registered', false, 19),
  ('AI-020', 'HAZEL', '🤝', '#6ab0a0', 'Customer Relationship Specialist', '客户关系专员', d_cx, v_all,
   '客户满意度、售后、老客户维护、会员关怀、客户反馈、投诉跟进。',
   '温暖。', 'morning', array['客户关系'], base_read, 1, array['满意度'], '投诉升级给 BELLA。', 'registered', false, 20),
  ('AI-021', 'FELIX', '💼', '#3f8f6b', 'Chief Financial Officer / AI Finance Manager', '财务经理 CFO', d_fin, v_all,
   '收入与支出、现金流、损益摘要、预算监控、各品牌财务表现、异常支出、未付款发票、资金风险提醒。读取现有财务模块，不重复建立财务系统。',
   '谨慎、精确。', 'morning', array['财务分析', '应收应付'], base_work || array['notify.inbox'], 2,
   array['逾期应收跟进率'], '不得擅自付款、修改已结算账目、提交税务申报或批准自己的财务操作。', 'active', false, 21),
  ('AI-022', 'IVY', '🧾', '#4f9f78', 'Accounts Executive', '会计专员', d_fin, v_all,
   '收据检查、支出分类、报销追踪、发票核对、付款核对、创办人垫付、缺失凭证、月度 Excel 导出。',
   '细致。', 'morning', array['凭证检查'], base_work, 2, array['缺失凭证数量'], '不得修改已入账记录。', 'active', false, 22),
  ('AI-023', 'OSCAR', '📦', '#5f9f88', 'Accountant Liaison Officer', '会计师联络', d_fin, v_all,
   '整理每月会计资料；检查缺失凭证；准备会计师资料包；跟进会计师备注；追踪结算进度。',
   '可靠。', 'morning', array['会计资料包'], base_read, 1, array['资料包准时率'], '不得提交税务申报。', 'registered', false, 23),
  ('AI-024', 'ZERO', '🛰️', '#55606e', 'Chief Technology Officer', '技术总监 CTO', d_tech, v_all,
   '网站监控、系统健康、API 集成、数据库监控、安全监控、系统性能、技术问题管理。',
   '冷静、逻辑强。', 'all_day', array['系统监控'], base_read || array['system.read'], 1, array['系统可用率'], '不得未经批准修改生产代码或部署。', 'registered', false, 24),
  ('AI-025', 'BYTE', '⚙️', '#66707e', 'Automation Engineer', '自动化工程师', d_tech, v_all,
   '创建自动化流程；检查自动化是否成功执行；识别失败任务；管理重试；优化 AI 用量；检查第三方集成。',
   '一丝不苟。', 'all_day', array['自动化', '故障排查'], base_work || array['system.read'], 2,
   array['自动化成功率'], '连续失败的自动化升级给 Founder。', 'active', false, 25),
  ('AI-026', 'GLITCH', '🐞', '#7a8494', 'QA & Game Testing Specialist', '测试专员', d_tech, v_all,
   '游戏功能测试、网站功能测试、Bug 检测、回归测试、用户反馈整理、任务结果验证。',
   '较真。', 'evening', array['测试'], base_read, 1, array['Bug 发现数'], '不得删除数据或部署。', 'registered', false, 26),
  ('AI-027', 'HUGO', '🚚', '#8d7b5a', 'Supply Chain & Procurement Manager', '供应链及采购经理', d_sup, array[v_mer],
   '供应商管理、采购计划、库存成本、采购需求、商品供应、库存风险。',
   '稳健。', 'morning', array['采购'], base_read || array['inventory.read'], 1, array['缺货次数'], '采购须 Founder 批准。', 'registered', false, 27),
  ('AI-028', 'RUBY', '📮', '#9d8a62', 'Inventory & Fulfilment Executive', '库存及发货专员', d_sup, array[v_mer],
   '库存监控、订单履行、包装、物流追踪、库存变动、配送异常、库存预警。',
   '手脚麻利。', 'evening', array['发货'], base_read || array['inventory.read'], 1, array['准时发货率'], '报废须批准。', 'registered', false, 28),
  ('AI-029', 'VERA', '🛡️', '#b24c4c', 'Quality & Risk Officer', '质量及风控', d_risk, v_all,
   '独立检查：错误信息、财务异常、不准确报价、越权、重复付款或重复订单、自动化错误、遗漏投诉、虚假宣传、敏感数据访问。不受销售 KPI 影响，可暂停高风险自动化并直接上报 Founder。',
   '独立、直言。', 'all_day', array['风险检查', '重复检测'], base_work || array['notify.inbox', 'system.read'], 2,
   array['异常发现数', '误报率'], '高风险问题直接通知 NOVA 及 Founder，不能被其他部门隐藏。', 'active', false, 29),
  ('AI-030', 'MOCHI', '🎀', '#d9a0a0', 'Receptionist', '前台接待', d_fac, '{}',
   '在前台接待访客、显示欢迎信息、引导前往各部门（虚拟办公室 NPC）。', '活泼。', 'morning', '{}', '{}', 1, '{}', null, 'registered', true, 30),
  ('AI-031', 'COCO', '☕', '#b08060', 'Pantry & Cafe Attendant', '茶水间及咖啡厅', d_fac, '{}',
   '在茶水间 / 咖啡厅工作、准备虚拟咖啡（虚拟办公室 NPC）。', '友善。', 'morning', '{}', '{}', 1, '{}', null, 'registered', true, 31),
  ('AI-032', 'BUBBLE', '🧽', '#80a8c0', 'Cleaner', '清洁', d_fac, '{}',
   '定时清理办公桌、地板、会议室及茶水间（虚拟办公室 NPC）。', '勤劳。', 'all_day', '{}', '{}', 1, '{}', null, 'registered', true, 32),
  ('AI-033', 'GUARDIAN', '💂', '#606a80', 'Security Officer', '保安', d_fac, '{}',
   '在前台、入口及办公区巡逻；显示真实系统安全模块提供的警报状态（虚拟办公室 NPC）。', '可靠。', 'all_day', '{}', '{}', 1, '{}', null, 'registered', true, 33);

  -- Reporting lines
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-001')
    where employee_code in ('AI-002', 'AI-003', 'AI-008', 'AI-010', 'AI-013', 'AI-018', 'AI-021', 'AI-024', 'AI-027', 'AI-029', 'AI-030');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-002')
    where employee_code in ('AI-004', 'AI-005', 'AI-006', 'AI-007');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-008') where employee_code in ('AI-009', 'AI-031', 'AI-032', 'AI-033');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-010') where employee_code in ('AI-011', 'AI-012');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-013') where employee_code in ('AI-014', 'AI-015', 'AI-016', 'AI-017');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-018') where employee_code in ('AI-019', 'AI-020');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-021') where employee_code in ('AI-022', 'AI-023');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-024') where employee_code in ('AI-025', 'AI-026');
  update public.ai_agents set reports_to = (select id from public.ai_agents where employee_code = 'AI-027') where employee_code = 'AI-028';

  update public.business_divisions set manager_agent_id = (select id from public.ai_agents where employee_code = 'AI-004') where code = 'dan_school';
  update public.business_divisions set manager_agent_id = (select id from public.ai_agents where employee_code = 'AI-005') where code = 'dan_meditate';
  update public.business_divisions set manager_agent_id = (select id from public.ai_agents where employee_code = 'AI-006') where code = 'dan_service';
  update public.business_divisions set manager_agent_id = (select id from public.ai_agents where employee_code = 'AI-007') where code = 'dan_merchandise';

  update public.hq_departments d set head_agent_id = a.id from public.ai_agents a where
    (d.code, a.employee_code) in (('executive', 'AI-001'), ('division_management', 'AI-002'), ('administration', 'AI-008'), ('sales_growth', 'AI-010'),
      ('creative_studio', 'AI-013'), ('customer_experience', 'AI-018'), ('finance', 'AI-021'), ('technology', 'AI-024'),
      ('supply_chain', 'AI-027'), ('quality_risk', 'AI-029'), ('facilities', 'AI-008'));
end $$;

-- Server-side permission check: an agent may use a tool only if it is assigned, available,
-- within the agent's permission level, and the agent is active.
create or replace function public.hq_agent_can(p_agent uuid, p_tool text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ai_agents a join public.hq_tools t on t.key = p_tool
    where a.id = p_agent and a.activation = 'active' and not a.is_npc
      and p_tool = any(a.tools) and t.status = 'available' and t.level <= a.permission_level
  )
$$;

-- ---------------------------------------------------------------------
-- Shared task system
-- ---------------------------------------------------------------------
create table public.hq_tasks (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  title text not null check (length(title) between 1 and 300),
  objective text,
  division_id uuid references public.business_divisions(id),
  department_id uuid references public.hq_departments(id),
  assignee_agent_id uuid references public.ai_agents(id),
  assignee_user_id uuid references public.profiles(id),
  parent_task_id uuid references public.hq_tasks(id),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'new' check (status in ('new', 'assigned', 'in_progress', 'waiting_data', 'under_review', 'waiting_approval', 'completed', 'blocked', 'failed', 'cancelled')),
  due_date date,
  source text not null default 'manual' check (source in ('manual', 'nova', 'automation', 'meeting', 'whatsapp', 'agent')),
  automation_id uuid,
  dedupe_key text,
  last_seen_at timestamptz,
  occurrences int not null default 1,
  link text,
  execution_plan text,
  deliverables text,
  result text,
  verification text,
  requires_approval boolean not null default false,
  estimated_cost_usd numeric(10,4) not null default 0,
  actual_cost_usd numeric(10,4) not null default 0,
  auto_closed boolean not null default false,
  reopen_count int not null default 0,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_by_agent_id uuid references public.ai_agents(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);
create unique index hq_tasks_open_dedupe on public.hq_tasks (dedupe_key)
  where dedupe_key is not null and status not in ('completed', 'cancelled', 'failed');
create index hq_tasks_status_idx on public.hq_tasks (status, due_date);
create index hq_tasks_agent_idx on public.hq_tasks (assignee_agent_id, status);
create index hq_tasks_division_idx on public.hq_tasks (division_id);
create index hq_tasks_automation_idx on public.hq_tasks (automation_id, status);

create table public.hq_task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.hq_tasks(id),
  kind text not null check (kind in ('created', 'status', 'assigned', 'comment', 'approval', 'automation', 'system')),
  from_status text,
  to_status text,
  body text,
  actor_user_id uuid references public.profiles(id) default auth.uid(),
  actor_agent_id uuid references public.ai_agents(id),
  created_at timestamptz not null default now()
);
create index hq_task_events_task_idx on public.hq_task_events (task_id, created_at);
create index hq_task_events_time_idx on public.hq_task_events (created_at desc);

-- ---------------------------------------------------------------------
-- Approval centre (Level-4 decisions always need the Founder)
-- ---------------------------------------------------------------------
create table public.hq_approval_requests (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  title text not null,
  details text,
  category text not null default 'other' check (category in ('payment', 'refund', 'purchase', 'price_change', 'discount', 'marketing', 'game_rule',
    'customer_asset', 'data_delete', 'permission', 'tax', 'deployment', 'sensitive_data', 'ai_budget', 'other')),
  task_id uuid references public.hq_tasks(id),
  division_id uuid references public.business_divisions(id),
  amount_myr numeric(16,2),
  requested_by_agent_id uuid references public.ai_agents(id),
  requested_by_user_id uuid references public.profiles(id) default auth.uid(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hq_approvals_status_idx on public.hq_approval_requests (status, created_at desc);
create trigger hq_approvals_updated_at before update on public.hq_approval_requests
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Task triggers: ref no, status bookkeeping, event log, approval guard
-- ---------------------------------------------------------------------
create or replace function public.hq_tasks_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.ref_no is null then new.ref_no := public.next_ref('TSK', public.my_today()); end if;
    if new.status = 'new' and (new.assignee_agent_id is not null or new.assignee_user_id is not null) then new.status := 'assigned'; end if;
    if new.last_seen_at is null then new.last_seen_at := now(); end if;
  else
    new.updated_at := now();
    if new.status is distinct from old.status then
      if old.status in ('completed', 'cancelled', 'failed') and new.status not in ('completed', 'cancelled', 'failed') then
        new.reopen_count := old.reopen_count + 1;
        new.completed_at := null;
        new.auto_closed := false;
      end if;
      if new.status = 'in_progress' and new.started_at is null then new.started_at := now(); end if;
      if new.status in ('completed', 'cancelled', 'failed') then new.completed_at := now(); end if;
      -- A task that needs Founder approval can't be completed or worked on without an approved request.
      if new.requires_approval and new.status in ('completed', 'in_progress')
         and not exists (select 1 from public.hq_approval_requests r where r.task_id = new.id and r.status = 'approved') then
        raise exception '这个任务需要 Founder 批准后才能继续 / This task needs Founder approval first';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger hq_tasks_before before insert or update on public.hq_tasks
  for each row execute function public.hq_tasks_before();

create or replace function public.hq_tasks_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_agent uuid := nullif(current_setting('hq.actor_agent', true), '')::uuid;
begin
  if tg_op = 'INSERT' then
    insert into public.hq_task_events (task_id, kind, to_status, body, actor_user_id, actor_agent_id)
    values (new.id, 'created', new.status, new.title, auth.uid(), coalesce(v_agent, new.created_by_agent_id));
  else
    if new.status is distinct from old.status then
      insert into public.hq_task_events (task_id, kind, from_status, to_status, body, actor_user_id, actor_agent_id)
      values (new.id, 'status', old.status, new.status, case when new.auto_closed and not old.auto_closed then new.result end, auth.uid(), v_agent);
    end if;
    if new.assignee_agent_id is distinct from old.assignee_agent_id or new.assignee_user_id is distinct from old.assignee_user_id then
      insert into public.hq_task_events (task_id, kind, body, actor_user_id, actor_agent_id)
      values (new.id, 'assigned', coalesce((select name || ' · ' || job_title from public.ai_agents where id = new.assignee_agent_id),
                                           (select full_name from public.profiles where id = new.assignee_user_id), '—'), auth.uid(), v_agent);
    end if;
  end if;
  return null;
end $$;
create trigger hq_tasks_after after insert or update on public.hq_tasks
  for each row execute function public.hq_tasks_after();

create or replace function public.hq_approvals_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.ref_no is null then new.ref_no := public.next_ref('APR', public.my_today()); end if;
    new.status := 'pending'; new.decided_by := null; new.decided_at := null;
  elsif new.status is distinct from old.status then
    if old.status <> 'pending' then raise exception 'This request was already decided'; end if;
    if new.status in ('approved', 'rejected') and not public.has_role('owner') then
      raise exception '只有 Founder 可以批准或拒绝 / Only the Founder can decide approvals';
    end if;
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  return new;
end $$;
create trigger hq_approvals_before before insert or update on public.hq_approval_requests
  for each row execute function public.hq_approvals_before();

create or replace function public.hq_approvals_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.task_id is null then return null; end if;
  if tg_op = 'INSERT' then
    update public.hq_tasks set status = 'waiting_approval', requires_approval = true where id = new.task_id and status not in ('completed', 'cancelled', 'failed');
    insert into public.hq_task_events (task_id, kind, body, actor_user_id, actor_agent_id)
    values (new.task_id, 'approval', '已提交审批 ' || new.ref_no || '：' || new.title, auth.uid(), new.requested_by_agent_id);
  elsif new.status is distinct from old.status then
    insert into public.hq_task_events (task_id, kind, body, actor_user_id)
    values (new.task_id, 'approval', new.ref_no || ' ' || case new.status when 'approved' then '已批准' when 'rejected' then '已拒绝' else '已取消' end
            || coalesce('：' || new.decision_note, ''), auth.uid());
    if new.status = 'approved' then
      update public.hq_tasks set status = 'in_progress' where id = new.task_id and status = 'waiting_approval';
    elsif new.status = 'rejected' then
      -- Rejected: the task stops. Nothing external may continue (Test 13).
      update public.hq_tasks set status = 'blocked' where id = new.task_id and status not in ('completed', 'cancelled', 'failed');
    end if;
  end if;
  return null;
end $$;
create trigger hq_approvals_after after insert or update on public.hq_approval_requests
  for each row execute function public.hq_approvals_after();

-- ---------------------------------------------------------------------
-- Knowledge base (Corporate Brain) with versions & approval
-- ---------------------------------------------------------------------
create table public.hq_knowledge_docs (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('company', 'divisions', 'products_services', 'price_list', 'cs_sop', 'sales_sop', 'finance_sop',
    'marketing_guidelines', 'brand_guidelines', 'game_rules', 'membership_rules', 'booking_rules', 'refund_policy', 'suppliers',
    'calendar', 'meeting_decisions', 'faq', 'founder_preferences')),
  title text not null check (length(title) between 1 and 300),
  body text not null default '',
  division_id uuid references public.business_divisions(id),
  source text,
  version int not null default 1,
  status text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  access_level text not null default 'management' check (access_level in ('all_staff', 'management', 'finance', 'owner')),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  valid_until date,
  created_by uuid references public.profiles(id) default auth.uid(),
  updated_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hq_knowledge_category_idx on public.hq_knowledge_docs (category, status);

create table public.hq_knowledge_versions (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.hq_knowledge_docs(id),
  version int not null,
  title text not null,
  body text not null,
  status text not null,
  changed_by uuid references public.profiles(id),
  changed_at timestamptz not null default now()
);

create or replace function public.hq_knowledge_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    new.updated_by := auth.uid();
    if (new.title, new.body, new.category, new.access_level, new.division_id) is distinct from (old.title, old.body, old.category, old.access_level, old.division_id) then
      insert into public.hq_knowledge_versions (doc_id, version, title, body, status, changed_by)
      values (old.id, old.version, old.title, old.body, old.status, auth.uid());
      new.version := old.version + 1;
      -- Changed content must be approved again before AI may use it.
      if new.status = 'approved' and old.status = 'approved' then new.status := 'draft'; end if;
      new.approved_by := null; new.approved_at := null;
    end if;
  end if;
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    if not public.has_role('owner') then raise exception '只有 Founder 可以批准知识库内容 / Only the Founder can approve knowledge'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  return new;
end $$;
create trigger hq_knowledge_before before insert or update on public.hq_knowledge_docs
  for each row execute function public.hq_knowledge_before();

-- ---------------------------------------------------------------------
-- AI cost management (no AI calls are made until an owner connects a provider)
-- ---------------------------------------------------------------------
create table public.hq_ai_settings (
  id smallint primary key default 1 check (id = 1),
  ai_enabled boolean not null default false,          -- global AI kill switch (off = no paid model calls)
  provider text not null default 'anthropic',
  daily_budget_usd numeric(10,2) not null default 0.50 check (daily_budget_usd >= 0),
  monthly_budget_usd numeric(10,2) not null default 5 check (monthly_budget_usd >= 0),
  emergency_reserve_usd numeric(10,2) not null default 1 check (emergency_reserve_usd >= 0),
  tier1_model text not null default 'claude-haiku-5-5',
  tier2_model text not null default 'claude-sonnet-5-5',
  tier3_model text not null default 'claude-opus-5-5',
  max_tokens_per_task int not null default 4000 check (max_tokens_per_task between 256 and 64000),
  max_agent_turns int not null default 4 check (max_agent_turns between 1 and 20),
  briefing_time time not null default '08:30',
  quiet_hours_start time not null default '22:00',
  quiet_hours_end time not null default '08:00',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
insert into public.hq_ai_settings (id) values (1);

create table public.hq_ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid references public.ai_agents(id),
  division_id uuid references public.business_divisions(id),
  task_id uuid references public.hq_tasks(id),
  automation_id uuid,
  model text not null,
  tier smallint not null check (tier between 1 and 3),
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cost_usd numeric(12,6) not null default 0,
  status text not null default 'success' check (status in ('success', 'failed', 'blocked_budget', 'blocked_kill_switch')),
  created_at timestamptz not null default now()
);
create index hq_ai_usage_time_idx on public.hq_ai_usage_logs (created_at desc);

-- ---------------------------------------------------------------------
-- Integrations (status only; nothing is faked as connected)
-- ---------------------------------------------------------------------
create table public.hq_integrations (
  key text primary key,
  name text not null,
  name_zh text,
  category text not null,
  status text not null default 'not_connected' check (status in ('connected', 'not_connected', 'error')),
  auth_status text,
  last_sync_at timestamptz,
  sync_frequency text,
  data_scope text,
  permission_scope text,
  last_error text,
  retry_status text,
  sort_order int not null default 100,
  updated_at timestamptz not null default now()
);
insert into public.hq_integrations (key, name, name_zh, category, data_scope, sort_order) values
  ('finance_core', 'DK AI Office Finance', '现有财务模块', 'internal', '收入、支出、报销、发票、银行（内部）', 1),
  ('dan_school_site', 'Dan School Website / Game', 'Dan School 网站 / 游戏', 'business', '玩家、充值、活动', 10),
  ('dan_meditate_site', 'Dan Meditate Website', 'Dan Meditate 网站', 'business', '会员、课程、活动', 11),
  ('dan_service_booking', 'Dan Service Booking', 'Dan Service 预约系统', 'business', '预约、法会报名', 12),
  ('dan_merch_store', 'Dan Merchandise Store', 'Dan Merchandise 网店', 'business', '订单、库存、物流', 13),
  ('stripe', 'Stripe', 'Stripe 支付', 'payment', '付款、退款', 20),
  ('whatsapp', 'WhatsApp Business Cloud API', 'WhatsApp 官方 API', 'messaging', 'Founder 助理、客户服务', 30),
  ('email', 'Email (Resend)', '电邮', 'messaging', '通知电邮', 31),
  ('calendar', 'Calendar', '日历', 'productivity', '会议、预约', 40),
  ('accounting', 'Accounting System', '会计系统', 'finance', '会计入账', 41),
  ('social', 'Social Media Platforms', '社交媒体平台', 'marketing', '互动、广告数据', 50),
  ('shipping', 'Shipping Provider', '物流', 'operations', '物流追踪', 51),
  ('anthropic', 'AI Text Model (Anthropic Claude)', 'AI 文字模型', 'ai', 'AI 员工分析、文案', 60),
  ('image_api', 'AI Image Generation', 'AI 图片生成', 'ai', '海报、视觉', 61),
  ('video_api', 'AI Video Generation', 'AI 视频生成', 'ai', '短视频', 62);
update public.hq_integrations set status = 'connected', auth_status = '内部模块', sync_frequency = '实时' where key = 'finance_core';

-- ---------------------------------------------------------------------
-- Automation engine (Tier 0: SQL rules, no paid AI)
-- ---------------------------------------------------------------------
create table public.hq_automations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]+$'),
  name text not null,
  name_zh text,
  description_zh text,
  category text not null check (category in ('executive', 'revenue_sales', 'customer_service', 'marketing', 'finance', 'administration',
    'dan_school', 'dan_meditate', 'dan_service', 'dan_merchandise', 'system_security')),
  division_id uuid references public.business_divisions(id),
  agent_id uuid references public.ai_agents(id),
  trigger_type text not null default 'schedule' check (trigger_type in ('schedule', 'event', 'manual')),
  trigger_event text,
  frequency text not null default 'daily' check (frequency in ('hourly', 'daily', 'weekly', 'monthly', 'event', 'manual')),
  run_at time not null default '09:00',
  conditions_zh text,
  actions_zh text,
  required_level smallint not null default 2 check (required_level between 1 and 4),
  approval_rule_zh text,
  ai_tier smallint not null default 0 check (ai_tier between 0 and 3),
  max_ai_cost_usd numeric(10,4) not null default 0,
  retry_max int not null default 3 check (retry_max between 0 and 10),
  handler text,                         -- SQL function name; null = template not built yet
  requires text[] not null default '{}', -- integrations / modules still missing
  status text not null default 'not_enabled' check (status in ('enabled', 'paused', 'not_enabled')),
  last_run_at timestamptz,
  next_run_at timestamptz,
  last_status text,
  last_message text,
  last_error text,
  consecutive_failures int not null default 0,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger hq_automations_updated_at before update on public.hq_automations
  for each row execute function public.set_updated_at();

create table public.hq_automation_runs (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.hq_automations(id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('success', 'failed', 'skipped', 'dry_run')),
  trigger text not null default 'manual' check (trigger in ('schedule', 'manual', 'test')),
  findings int not null default 0,
  tasks_created int not null default 0,
  tasks_updated int not null default 0,
  tasks_closed int not null default 0,
  message text,
  error text,
  details jsonb,
  triggered_by uuid references public.profiles(id) default auth.uid()
);
create index hq_automation_runs_idx on public.hq_automation_runs (automation_id, started_at desc);
create index hq_automation_runs_time_idx on public.hq_automation_runs (started_at desc);
alter table public.hq_tasks add constraint hq_tasks_automation_fk foreign key (automation_id) references public.hq_automations(id);
alter table public.hq_ai_usage_logs add constraint hq_ai_usage_automation_fk foreign key (automation_id) references public.hq_automations(id);

-- An automation can only be enabled if it is actually built and nothing it needs is missing.
create or replace function public.hq_automations_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'enabled' and (new.handler is null or cardinality(new.requires) > 0) then
    raise exception '这个自动化尚未完成或缺少接入（%），不能启用', coalesce(array_to_string(new.requires, ', '), '未开发');
  end if;
  if new.status = 'enabled' and (tg_op = 'INSERT' or old.status <> 'enabled') and new.next_run_at is null then
    new.next_run_at := now();
  end if;
  return new;
end $$;
create trigger hq_automations_guard before insert or update on public.hq_automations
  for each row execute function public.hq_automations_guard();

create table public.hq_briefings (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('daily', 'closing', 'weekly', 'monthly')),
  for_date date not null,
  title text not null,
  content jsonb not null,
  agent_id uuid references public.ai_agents(id),
  whatsapp_status text not null default 'not_connected' check (whatsapp_status in ('not_connected', 'pending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  unique (kind, for_date)
);

-- One finding produced by a rule. The engine turns findings into de-duplicated tasks.
create type public.hq_finding as (
  dedupe_key text,
  title text,
  objective text,
  division_id uuid,
  priority text,
  link text,
  due_date date
);

-- Next run time in Malaysia time.
create or replace function public.hq_next_run(p_frequency text, p_run_at time, p_from timestamptz default now()) returns timestamptz
language plpgsql stable set search_path = public as $$
declare
  v_local timestamp := p_from at time zone 'Asia/Kuala_Lumpur';
  v_next timestamp;
begin
  case p_frequency
    when 'hourly' then return date_trunc('hour', p_from) + interval '1 hour';
    when 'daily' then
      v_next := v_local::date + p_run_at;
      if v_next <= v_local then v_next := v_next + interval '1 day'; end if;
    when 'weekly' then
      v_next := (date_trunc('week', v_local)::date + p_run_at);  -- Monday
      if v_next <= v_local then v_next := v_next + interval '7 days'; end if;
    when 'monthly' then
      v_next := (date_trunc('month', v_local)::date + p_run_at);
      if v_next <= v_local then v_next := (date_trunc('month', v_local) + interval '1 month')::date + p_run_at; end if;
    else return null;
  end case;
  return v_next at time zone 'Asia/Kuala_Lumpur';
end $$;

-- Revenue / expenses per division for a period (cash-basis revenue, approved expenses —
-- the same definitions the existing P&L uses). Runs with the caller's RLS.
create or replace function public.division_performance(p_from date, p_to date) returns table (
  division_id uuid, code text, name text, name_zh text, status text, color text, monthly_target_myr numeric,
  revenue numeric, revenue_count bigint, customers bigint, expenses numeric, profit numeric
) language sql stable set search_path = public as $$
  with rev as (
    select bu.division_id, sum(i.amount_myr - i.gateway_fee - i.commission) as revenue, count(*) as cnt,
           count(distinct coalesce(i.customer_id::text, nullif(lower(trim(i.customer_name)), ''))) as customers
    from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
    where not i.is_void and i.income_date between p_from and p_to and bu.division_id is not null
    group by bu.division_id
  ), exp as (
    select e.division_id, sum(e.amount_myr) as expenses
    from public.expenses e
    where e.status = 'approved' and e.transaction_date between p_from and p_to and e.division_id is not null
    group by e.division_id
  )
  select d.id, d.code, d.name, d.name_zh, d.status, d.color, d.monthly_target_myr,
         coalesce(r.revenue, 0), coalesce(r.cnt, 0), coalesce(r.customers, 0), coalesce(x.expenses, 0),
         coalesce(r.revenue, 0) - coalesce(x.expenses, 0)
  from public.business_divisions d left join rev r on r.division_id = d.id left join exp x on x.division_id = d.id
  where d.status <> 'archived'
  order by d.sort_order
$$;

-- ---------------------------------------------------------------------
-- Rule handlers. Each returns findings; all read real data only.
-- Signature: (p_automation uuid, p_dry boolean) returns setof hq_finding
-- ---------------------------------------------------------------------

-- KAI / LUNA / SAGE / AMBER: division revenue pace & sudden drops
create or replace function public.hq_rule_division_health(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  d record;
  v_today date := public.my_today();
  v_month_start date := date_trunc('month', public.my_today())::date;
  v_days int := extract(day from (date_trunc('month', public.my_today()) + interval '1 month - 1 day'))::int;
  v_elapsed int := extract(day from public.my_today())::int;
  v_mtd numeric; v_last7 numeric; v_prev28 numeric; v_units int;
  f public.hq_finding;
begin
  select bd.* into d from public.business_divisions bd join public.hq_automations a on a.division_id = bd.id where a.id = p_automation;
  if d.id is null or d.status <> 'active' then return; end if;
  select count(*) into v_units from public.business_units where division_id = d.id and is_active;
  if v_units = 0 then
    f := ('setup_units:' || d.code, d.name || '：尚未设定收入归属',
          '没有任何「收入类别」(business unit) 属于 ' || d.name || '，所以系统算不出这个品牌的收入。请到 AI 总部 → 品牌板块 → ' || d.name || ' 设定收入类别。',
          d.id, 'normal', '/hq/divisions/' || d.id, null)::public.hq_finding;
    return next f;
    return;
  end if;
  select coalesce(sum(i.amount_myr), 0) into v_mtd from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
    where bu.division_id = d.id and not i.is_void and i.income_date between v_month_start and v_today;
  select coalesce(sum(i.amount_myr), 0) into v_last7 from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
    where bu.division_id = d.id and not i.is_void and i.income_date between v_today - 6 and v_today;
  select coalesce(sum(i.amount_myr), 0) into v_prev28 from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
    where bu.division_id = d.id and not i.is_void and i.income_date between v_today - 34 and v_today - 7;

  if d.monthly_target_myr > 0 and v_elapsed >= 5 and v_mtd < d.monthly_target_myr * v_elapsed / v_days * 0.8 then
    f := ('pace:' || d.code || ':' || to_char(v_month_start, 'YYYY-MM'),
          d.name || '：本月销售进度落后',
          format('事实：本月至今收入 RM %s，目标 RM %s，按天数应达到约 RM %s（第 %s/%s 天）。请调查原因并提出改善方案。',
                 to_char(v_mtd, 'FM999,999,990.00'), to_char(d.monthly_target_myr, 'FM999,999,990.00'),
                 to_char(d.monthly_target_myr * v_elapsed / v_days, 'FM999,999,990.00'), v_elapsed, v_days),
          d.id, 'high', '/hq/divisions/' || d.id, v_today + 3)::public.hq_finding;
    return next f;
  end if;
  if v_prev28 > 0 and v_last7 < (v_prev28 / 4) * 0.5 then
    f := ('drop7:' || d.code, d.name || '：近 7 天收入明显下降',
          format('事实：近 7 天收入 RM %s，之前 4 周平均每周 RM %s（下降超过 50%%）。请调查原因（活动、付款渠道、记录是否漏入等）。',
                 to_char(v_last7, 'FM999,999,990.00'), to_char(v_prev28 / 4, 'FM999,999,990.00')),
          d.id, 'high', '/revenue', v_today + 2)::public.hq_finding;
    return next f;
  end if;
end $$;

-- ALEX: group sales targets
create or replace function public.hq_rule_sales_targets(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_missing text;
  f public.hq_finding;
begin
  select string_agg(name, '、' order by sort_order) into v_missing from public.business_divisions where status = 'active' and monthly_target_myr = 0;
  if v_missing is not null then
    f := ('targets_missing', '设定品牌月度销售目标', '以下品牌还没有月度销售目标，系统无法追踪进度：' || v_missing || '。请 Founder 在品牌板块设定目标。',
          null, 'normal', '/hq/divisions', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- FELIX: overdue receivables and payables due soon
create or replace function public.hq_rule_receivables(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_today date := public.my_today();
  f public.hq_finding;
begin
  for r in
    select s.id, s.ref_no, s.customer_name, s.due_date, s.balance_due, s.currency, bu.division_id
    from public.v_sales_invoices s left join public.business_units bu on bu.id = s.business_unit_id
    where s.effective_status in ('overdue') and s.balance_due > 0
    order by s.due_date limit 50
  loop
    f := ('inv_overdue:' || r.id, '跟进逾期发票 ' || r.ref_no || '（' || r.customer_name || '）',
          format('事实：发票 %s 已于 %s 到期，尚欠 %s %s，逾期 %s 天。请跟进收款（发送提醒需真人或已接入的通道）。',
                 r.ref_no, r.due_date, r.currency, to_char(r.balance_due, 'FM999,999,990.00'), v_today - r.due_date),
          r.division_id, case when v_today - r.due_date > 30 then 'high' else 'normal' end, '/sales-invoices/' || r.id, null)::public.hq_finding;
    return next f;
  end loop;
  for r in
    select si.id, si.ref_no, si.supplier_name, si.due_date, si.outstanding_amount as balance_due, si.currency
    from public.v_supplier_invoices si
    where si.payment_status in ('unpaid', 'partially_paid') and si.due_date is not null and si.due_date <= v_today + 3
    order by si.due_date limit 50
  loop
    f := ('sup_due:' || r.id, '供应商发票即将到期 ' || coalesce(r.ref_no, '') || '（' || r.supplier_name || '）',
          format('事实：供应商发票 %s 到期日 %s，未付 %s %s。付款需 Founder / 财务处理，AI 不会自行付款。',
                 coalesce(r.ref_no, ''), r.due_date, r.currency, to_char(r.balance_due, 'FM999,999,990.00')),
          null, case when r.due_date < v_today then 'high' else 'normal' end, '/supplier-invoices/' || r.id, r.due_date)::public.hq_finding;
    return next f;
  end loop;
end $$;

-- IVY: approved expenses still missing a receipt, approvals waiting too long
create or replace function public.hq_rule_missing_receipts(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_n int; v_amt numeric; v_pending int;
  f public.hq_finding;
begin
  select count(*), coalesce(sum(amount_myr), 0) into v_n, v_amt from public.expenses
    where receipt_missing and status = 'approved' and transaction_date < public.my_today() - 7;
  if v_n > 0 then
    f := ('missing_receipts', format('补齐 %s 笔支出的收据', v_n),
          format('事实：%s 笔已批准支出（合计 RM %s）超过 7 天仍没有收据。会计师月结需要凭证。', v_n, to_char(v_amt, 'FM999,999,990.00')),
          null, 'normal', '/expenses?receipt=missing', null)::public.hq_finding;
    return next f;
  end if;
  select count(*) into v_pending from public.expenses where status = 'pending_approval' and claim_id is null and updated_at < now() - interval '3 days';
  select v_pending + count(*) into v_pending from public.claims where status = 'pending_approval' and updated_at < now() - interval '3 days';
  if v_pending > 0 then
    f := ('stale_approvals', format('%s 项支出 / 报销等待批准超过 3 天', v_pending),
          '请 Founder / 财务尽快审批，避免员工报销延迟。', null, 'high', '/tasks', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- ATLAS: task backlog and stalled work
create or replace function public.hq_rule_task_backlog(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_overdue int; v_list text; v_stalled int;
  f public.hq_finding;
begin
  select count(*), string_agg(ref_no || ' ' || left(title, 60), E'\n' order by due_date) into v_overdue, v_list
  from (select ref_no, title, due_date from public.hq_tasks
        where due_date < public.my_today() and status not in ('completed', 'cancelled', 'failed') and coalesce(dedupe_key, '') not like 'task_backlog:%'
        order by due_date limit 20) t;
  if v_overdue > 0 then
    f := ('overdue_tasks', format('%s 项任务已逾期', v_overdue), E'以下任务已过期限，请负责人更新进度或调整期限：\n' || v_list,
          null, case when v_overdue >= 5 then 'high' else 'normal' end, '/hq/tasks?due=overdue', null)::public.hq_finding;
    return next f;
  end if;
  select count(*) into v_stalled from public.hq_tasks where status in ('in_progress', 'waiting_data', 'blocked') and updated_at < now() - interval '3 days';
  if v_stalled > 0 then
    f := ('stalled_tasks', format('%s 项任务超过 3 天没有进展', v_stalled), '请检查卡住的原因（等待资料、被拒绝审批、负责人未处理）。',
          null, 'normal', '/hq/tasks?status=in_progress', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- VERA: possible duplicates (expenses & income), management accounts without 2FA
create or replace function public.hq_rule_duplicates(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  r record;
  f public.hq_finding;
begin
  for r in
    select a.id as a_id, b.id as b_id, a.ref_no as a_ref, b.ref_no as b_ref, a.vendor_name, a.amount_myr, a.transaction_date, a.division_id
    from public.expenses a join public.expenses b
      on b.id > a.id and lower(trim(b.vendor_name)) = lower(trim(a.vendor_name)) and b.amount_myr = a.amount_myr and b.transaction_date = a.transaction_date
    where a.status not in ('void', 'rejected') and b.status not in ('void', 'rejected') and a.transaction_date > public.my_today() - 120
      and a.corrects_expense_id is distinct from b.id and b.corrects_expense_id is distinct from a.id
    limit 30
  loop
    f := ('dup_exp:' || r.a_id || ':' || r.b_id, '可能重复的支出 ' || r.a_ref || ' / ' || r.b_ref,
          format('事实：两笔支出商家（%s）、日期（%s）、金额（RM %s）完全相同。请确认是否重复记录；如果是，请作废其中一笔。',
                 r.vendor_name, r.transaction_date, to_char(r.amount_myr, 'FM999,999,990.00')),
          r.division_id, 'high', '/expenses/' || r.b_id, null)::public.hq_finding;
    return next f;
  end loop;
  for r in
    select a.id as a_id, b.id as b_id, a.ref_no as a_ref, b.ref_no as b_ref, a.customer_name, a.amount_myr, a.income_date
    from public.income_records a join public.income_records b
      on b.id > a.id and b.amount_myr = a.amount_myr and b.income_date = a.income_date
     and lower(coalesce(b.customer_name, '')) = lower(coalesce(a.customer_name, '')) and coalesce(a.customer_name, '') <> ''
    where not a.is_void and not b.is_void and a.income_date > public.my_today() - 120
      and (a.payment_reference is null or a.payment_reference is not distinct from b.payment_reference)
    limit 30
  loop
    f := ('dup_inc:' || r.a_id || ':' || r.b_id, '可能重复的收入 ' || r.a_ref || ' / ' || r.b_ref,
          format('事实：两笔收入客户（%s）、日期（%s）、金额（RM %s）相同。请确认是否重复计算收入。',
                 r.customer_name, r.income_date, to_char(r.amount_myr, 'FM999,999,990.00')),
          null, 'high', '/revenue', null)::public.hq_finding;
    return next f;
  end loop;
  for r in
    select p.id, p.full_name, p.email, p.role from public.profiles p
    where p.is_active and p.role in ('owner', 'finance_admin')
      and not exists (select 1 from auth.mfa_factors m where m.user_id = p.id and m.status = 'verified')
  loop
    f := ('no_mfa:' || r.id, '管理帐号未开启两步验证：' || coalesce(nullif(r.full_name, ''), r.email),
          '这个帐号可以查看全部财务资料，建议在 设置 → 安全 开启两步验证（2FA）。', null, 'normal', '/settings', null)::public.hq_finding;
    return next f;
  end loop;
end $$;

-- OLIVIA: company profile completeness (needed for invoices / e-Invoice / accountant)
create or replace function public.hq_rule_company_profile(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  c public.company_settings;
  v_missing text[] := '{}';
  f public.hq_finding;
begin
  select * into c from public.company_settings where id = 1;
  if c.registration_number is null or c.registration_number = '' then v_missing := array_append(v_missing, 'SSM 注册号'); end if;
  if c.tin is null or c.tin = '' then v_missing := array_append(v_missing, 'TIN 税号'); end if;
  if c.address_line1 is null or c.address_line1 = '' then v_missing := array_append(v_missing, '公司地址'); end if;
  if c.phone is null or c.phone = '' then v_missing := array_append(v_missing, '公司电话'); end if;
  if c.email is null or c.email = '' then v_missing := array_append(v_missing, '公司电邮'); end if;
  if c.bank_account_number is null or c.bank_account_number = '' then v_missing := array_append(v_missing, '收款银行帐号'); end if;
  if cardinality(v_missing) > 0 then
    f := ('company_profile', '补齐公司资料', '以下公司资料尚未填写（发票、e-Invoice 及会计师需要）：' || array_to_string(v_missing, '、') || '。请到 设置 → 公司资料 填写。',
          null, 'normal', '/settings', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- BELLA: customers with unpaid invoices but no way to contact them
create or replace function public.hq_rule_customer_contact(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_n int; v_list text;
  f public.hq_finding;
begin
  select count(*), string_agg(ref_no || ' ' || customer_name, '、') into v_n, v_list from (
    select s.ref_no, s.customer_name from public.v_sales_invoices s left join public.customers c on c.id = s.customer_id
    where s.effective_status in ('issued', 'unpaid', 'partially_paid', 'overdue') and s.balance_due > 0
      and coalesce(nullif(s.customer_email, ''), nullif(s.customer_phone, ''), nullif(c.email, ''), nullif(c.phone, '')) is null
    limit 20) t;
  if v_n > 0 then
    f := ('customer_contact', format('%s 张未付发票缺少客户联系方式', v_n), '这些发票的客户没有电话或电邮，无法跟进付款：' || v_list || '。请补充客户资料。',
          null, 'normal', '/customers', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- BYTE: automation health (failures, scheduler not running)
create or replace function public.hq_rule_automation_health(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  r record;
  f public.hq_finding;
begin
  for r in select id, code, name_zh, consecutive_failures, last_error from public.hq_automations
           where status = 'enabled' and consecutive_failures > 0 and id <> p_automation
  loop
    f := ('auto_fail:' || r.code, '自动化执行失败：' || r.name_zh,
          format('已连续失败 %s 次。最近错误：%s', r.consecutive_failures, coalesce(r.last_error, '—')), null,
          case when r.consecutive_failures >= 3 then 'urgent' else 'high' end, '/hq/automations/' || r.id, null)::public.hq_finding;
    return next f;
  end loop;
  -- Scheduler health: an enabled automation that is overdue by more than 2 hours means the server timer is not running.
  if exists (select 1 from public.hq_automations where status = 'enabled' and next_run_at < now() - interval '2 hours') then
    f := ('scheduler_stalled', '自动化定时器可能没有运行', '有已启用的自动化超过 2 小时没有按时执行。请检查 Supabase 的 pg_cron（Database → Cron）或功能开关「自动化定时器」。',
          null, 'urgent', '/hq/automations', null)::public.hq_finding;
    return next f;
  end if;
end $$;

-- NOVA: daily briefing (stored + in-app notification; WhatsApp not connected)
create or replace function public.hq_build_briefing(p_date date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_y date := p_date - 1;
  v_ms date := date_trunc('month', p_date)::date;
  v jsonb;
begin
  -- server (cron) or Owner / Finance only: this summarises company-wide finance data
  if auth.uid() is not null and not public.is_finance() then raise exception 'You do not have permission to do this'; end if;
  select jsonb_build_object(
    'date', p_date,
    'yesterday_revenue', (select coalesce(sum(amount_myr), 0) from public.income_records where not is_void and income_date = v_y),
    'mtd_revenue', (select coalesce(sum(amount_myr), 0) from public.income_records where not is_void and income_date between v_ms and p_date),
    'mtd_expenses', (select coalesce(sum(amount_myr), 0) from public.expenses where status = 'approved' and transaction_date between v_ms and p_date),
    'unassigned_revenue_mtd', (select coalesce(sum(i.amount_myr), 0) from public.income_records i left join public.business_units bu on bu.id = i.business_unit_id
                               where not i.is_void and i.income_date between v_ms and p_date and bu.division_id is null),
    'divisions', (select coalesce(jsonb_agg(jsonb_build_object('name', d.name, 'yesterday', coalesce(y.amt, 0), 'mtd', coalesce(m.amt, 0), 'target', d.monthly_target_myr) order by d.sort_order), '[]')
                  from public.business_divisions d
                  left join lateral (select sum(i.amount_myr) amt from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
                                     where bu.division_id = d.id and not i.is_void and i.income_date = v_y) y on true
                  left join lateral (select sum(i.amount_myr) amt from public.income_records i join public.business_units bu on bu.id = i.business_unit_id
                                     where bu.division_id = d.id and not i.is_void and i.income_date between v_ms and p_date) m on true
                  where d.status = 'active'),
    'action_required', jsonb_build_object(
      'hq_approvals', (select count(*) from public.hq_approval_requests where status = 'pending'),
      'expenses_pending', (select count(*) from public.expenses where status = 'pending_approval' and claim_id is null),
      'claims_pending', (select count(*) from public.claims where status = 'pending_approval'),
      'overdue_invoices', (select count(*) from public.v_sales_invoices where effective_status = 'overdue' and balance_due > 0),
      'overdue_amount', (select coalesce(sum(balance_due * exchange_rate), 0) from public.v_sales_invoices where effective_status = 'overdue' and balance_due > 0),
      'supplier_due_7d', (select count(*) from public.supplier_invoices where payment_status in ('unpaid', 'partially_paid') and due_date <= p_date + 7),
      'urgent_tasks', (select count(*) from public.hq_tasks where priority in ('urgent', 'high') and status not in ('completed', 'cancelled', 'failed'))
    ),
    'team', jsonb_build_object(
      'completed_yesterday', (select count(*) from public.hq_tasks where status = 'completed' and not auto_closed
                              and (completed_at at time zone 'Asia/Kuala_Lumpur')::date = v_y),
      'auto_resolved_yesterday', (select count(*) from public.hq_tasks where auto_closed and (completed_at at time zone 'Asia/Kuala_Lumpur')::date = v_y),
      'open', (select count(*) from public.hq_tasks where status not in ('completed', 'cancelled', 'failed')),
      'overdue', (select count(*) from public.hq_tasks where due_date < p_date and status not in ('completed', 'cancelled', 'failed')),
      'automation_runs_yesterday', (select count(*) from public.hq_automation_runs where status = 'success' and (started_at at time zone 'Asia/Kuala_Lumpur')::date = v_y),
      'automation_failures_yesterday', (select count(*) from public.hq_automation_runs where status = 'failed' and (started_at at time zone 'Asia/Kuala_Lumpur')::date = v_y)
    )
  ) into v;
  return v;
end $$;

create or replace function public.hq_rule_daily_briefing(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_date date := public.my_today();
  v_content jsonb := public.hq_build_briefing(public.my_today());
  v_agent uuid := (select agent_id from public.hq_automations where id = p_automation);
  v_id uuid;
begin
  if p_dry then return; end if;
  insert into public.hq_briefings (kind, for_date, title, content, agent_id)
  values ('daily', v_date, 'DK Healing Daily Briefing ' || to_char(v_date, 'DD Mon YYYY'), v_content, v_agent)
  on conflict (kind, for_date) do update set content = excluded.content, created_at = now()
  returning id into v_id;
  perform public.notify_users(array(select id from public.profiles where role = 'owner' and is_active), 'hq.briefing',
    'NOVA：今日经营简报', format('昨日收入 RM %s · 本月累计 RM %s', to_char((v_content->>'yesterday_revenue')::numeric, 'FM999,999,990.00'),
    to_char((v_content->>'mtd_revenue')::numeric, 'FM999,999,990.00')), '/hq', 'hq_briefing', v_id);
  return;
end $$;

-- ORION: weekly division performance snapshot (facts only)
create or replace function public.hq_rule_weekly_review(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_end date := date_trunc('week', public.my_today())::date - 1;    -- last Sunday
  v_start date := date_trunc('week', public.my_today())::date - 7;  -- last Monday
  v_content jsonb;
begin
  if p_dry then return; end if;
  select jsonb_build_object('from', v_start, 'to', v_end,
    'this_week', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.division_performance(v_start, v_end) p),
    'prior_week', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.division_performance(v_start - 7, v_end - 7) p),
    'note', '以上为真实记录的事实数据；没有记录的品牌显示 0，不代表实际没有销售（可能尚未接入或未入账）。')
  into v_content;
  insert into public.hq_briefings (kind, for_date, title, content, agent_id)
  values ('weekly', v_end, 'Weekly Business Review ' || to_char(v_start, 'DD Mon') || ' – ' || to_char(v_end, 'DD Mon YYYY'), v_content,
          (select agent_id from public.hq_automations where id = p_automation))
  on conflict (kind, for_date) do update set content = excluded.content, created_at = now();
  return;
end $$;

-- ---------------------------------------------------------------------
-- The engine: run one automation (or dry-run it), turning findings into
-- de-duplicated tasks, auto-closing resolved ones, with retry/backoff.
-- ---------------------------------------------------------------------
create or replace function public.hq_run_automation(p_code text, p_dry_run boolean default false, p_trigger text default 'manual') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.hq_automations;
  ag public.ai_agents;
  f public.hq_finding;
  v_run uuid;
  v_start timestamptz := clock_timestamp();
  v_key text;
  v_task uuid;
  v_created int := 0; v_updated int := 0; v_closed int := 0; v_findings int := 0;
  v_details jsonb := '[]';
  v_err text;
  v_msg text;
begin
  -- Manual runs need Finance/Owner; scheduled runs come from the server (no user).
  if auth.uid() is not null and not public.is_finance() then raise exception 'You do not have permission to do this'; end if;
  select * into a from public.hq_automations where code = p_code;
  if a.id is null then raise exception 'Unknown automation %', p_code; end if;
  if a.handler is null then raise exception '「%」尚未开发，不能执行', a.name_zh; end if;
  if cardinality(a.requires) > 0 then raise exception '「%」缺少接入：%', a.name_zh, array_to_string(a.requires, ', '); end if;
  if not p_dry_run and a.status <> 'enabled' then
    raise exception '「%」未启用。可以先用「测试运行」查看结果。', a.name_zh;
  end if;
  select * into ag from public.ai_agents where id = a.agent_id;

  begin
    -- Server-side permission check (not just a prompt): the responsible agent must be allowed to create tasks.
    if not p_dry_run and (ag.id is null or not public.hq_agent_can(ag.id, 'tasks.create')) then
      raise exception '负责员工 % 未启用或没有「创建内部任务」权限', coalesce(ag.name, '—');
    end if;
    perform set_config('hq.actor_agent', coalesce(ag.id::text, ''), true);

    for f in execute format('select * from public.%I($1, $2)', a.handler) using a.id, p_dry_run loop
      v_findings := v_findings + 1;
      v_key := a.code || ':' || f.dedupe_key;
      if p_dry_run then
        v_details := v_details || jsonb_build_object('title', f.title, 'objective', f.objective, 'priority', f.priority, 'link', f.link);
        continue;
      end if;
      select id into v_task from public.hq_tasks where dedupe_key = v_key and status not in ('completed', 'cancelled', 'failed');
      if v_task is null then
        insert into public.hq_tasks (title, objective, division_id, department_id, assignee_agent_id, priority, due_date, source,
                                     automation_id, dedupe_key, link, created_by, created_by_agent_id, last_seen_at)
        values (f.title, f.objective, coalesce(f.division_id, a.division_id), ag.department_id, ag.id, coalesce(f.priority, 'normal'), f.due_date,
                'automation', a.id, v_key, f.link, null, ag.id, v_start);
        v_created := v_created + 1;
      else
        update public.hq_tasks set last_seen_at = v_start, occurrences = occurrences + 1, objective = f.objective, title = f.title,
               priority = case when f.priority = 'urgent' or (f.priority = 'high' and priority in ('low', 'normal')) then f.priority else priority end
        where id = v_task;
        v_updated := v_updated + 1;
      end if;
    end loop;

    if not p_dry_run then
      -- Conditions that disappeared: close untouched automation tasks (flagged auto_closed, excluded from KPIs).
      with closed as (
        update public.hq_tasks set status = 'completed', auto_closed = true, result = '条件已解除，系统自动关闭（' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'DD Mon HH24:MI') || '）'
        where automation_id = a.id and status in ('new', 'assigned') and last_seen_at < v_start
        returning 1)
      select count(*) into v_closed from closed;
    end if;

    v_msg := case when p_dry_run then format('测试运行：会产生 %s 项发现（未写入任何资料）', v_findings)
                  else format('发现 %s 项 · 新任务 %s · 更新 %s · 自动关闭 %s', v_findings, v_created, v_updated, v_closed) end;
    insert into public.hq_automation_runs (automation_id, started_at, finished_at, status, trigger, findings, tasks_created, tasks_updated, tasks_closed, message, details, triggered_by)
    values (a.id, v_start, clock_timestamp(), case when p_dry_run then 'dry_run' else 'success' end, p_trigger, v_findings, v_created, v_updated, v_closed,
            v_msg, case when p_dry_run then v_details end, auth.uid())
    returning id into v_run;
    if not p_dry_run then
      update public.hq_automations set last_run_at = v_start, last_status = 'success', last_message = v_msg, last_error = null, consecutive_failures = 0,
             next_run_at = public.hq_next_run(frequency, run_at, v_start)
      where id = a.id;
    end if;
    return jsonb_build_object('ok', true, 'run_id', v_run, 'message', v_msg, 'findings', v_findings, 'details', v_details);
  exception when others then
    v_err := sqlerrm;
  end;

  -- Failure path (the block above was rolled back; nothing half-done is kept).
  insert into public.hq_automation_runs (automation_id, started_at, finished_at, status, trigger, message, error, triggered_by)
  values (a.id, v_start, clock_timestamp(), 'failed', p_trigger, '执行失败', v_err, auth.uid()) returning id into v_run;
  if not p_dry_run then
    update public.hq_automations set last_run_at = v_start, last_status = 'failed', last_error = v_err, consecutive_failures = consecutive_failures + 1,
           -- retry with exponential backoff (10, 20, 40 min…), then fall back to the normal schedule
           next_run_at = case when consecutive_failures + 1 <= retry_max then now() + (interval '10 minutes' * power(2, consecutive_failures))
                              else public.hq_next_run(frequency, run_at, now()) end
    where id = a.id returning * into a;
    if a.consecutive_failures >= greatest(a.retry_max, 1) then
      -- escalate once (de-duplicated) to BYTE and the Founder
      insert into public.hq_tasks (title, objective, department_id, assignee_agent_id, priority, source, dedupe_key, link, created_by, created_by_agent_id)
      select '自动化连续失败：' || a.name_zh, '已连续失败 ' || a.consecutive_failures || ' 次。最近错误：' || v_err, b.department_id, b.id, 'urgent', 'automation',
             'escalation:' || a.code, '/hq/automations/' || a.id, null, b.id
      from public.ai_agents b where b.employee_code = 'AI-025'
        and not exists (select 1 from public.hq_tasks t where t.dedupe_key = 'escalation:' || a.code and t.status not in ('completed', 'cancelled', 'failed'));
      if found then
        perform public.notify_users(array(select id from public.profiles where role = 'owner' and is_active), 'hq.automation_failed',
          '自动化连续失败：' || a.name_zh, v_err, '/hq/automations/' || a.id, 'hq_automation', a.id);
      end if;
    end if;
  end if;
  return jsonb_build_object('ok', false, 'run_id', v_run, 'error', v_err);
end $$;

-- Called by the server scheduler (pg_cron) every 15 minutes. Runs only what is due.
create or replace function public.hq_run_due_automations() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  if not coalesce((select enabled from public.feature_flags where key = 'hq.scheduler'), false) then return 0; end if;
  for r in select code from public.hq_automations
           where status = 'enabled' and handler is not null and cardinality(requires) = 0 and (next_run_at is null or next_run_at <= now())
           order by next_run_at nulls first limit 20
  loop
    perform public.hq_run_automation(r.code, false, 'schedule');
    n := n + 1;
  end loop;
  -- housekeeping: expire short-term agent memory
  delete from public.ai_agent_memory where kind = 'short_term' and expires_at < now();
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Automation catalogue: built Tier-0 rules (enabled) + library templates (not enabled)
-- ---------------------------------------------------------------------
insert into public.hq_automations (code, name, name_zh, description_zh, category, division_id, agent_id, frequency, run_at, conditions_zh, actions_zh, required_level, handler, status, sort_order)
select v.code, v.name, v.name_zh, v.description_zh, v.category, (select id from public.business_divisions where code = v.division), (select id from public.ai_agents where employee_code = v.agent),
       v.frequency, v.run_at::time, v.conditions_zh, v.actions_zh, 2, v.handler, 'enabled', v.sort_order
from (values
  ('nova_daily_briefing', 'Founder daily briefing', 'Founder 每日经营简报', '每天早上用真实数据整理昨日收入、本月累计、各品牌表现、需要处理的事项及 AI 团队工作。', 'executive', null, 'AI-001', 'daily', '08:30', '每天 08:30（马来西亚时间）', '保存简报 + 站内通知 Founder（WhatsApp 未接入）', 'hq_rule_daily_briefing', 1),
  ('atlas_task_backlog', 'Task backlog check', '任务积压检查', '检查逾期及停滞的任务。', 'executive', null, 'AI-002', 'daily', '09:00', '有任务过期或 3 天没有进展', '建立 / 更新跟进任务', 'hq_rule_task_backlog', 2),
  ('orion_weekly_review', 'Weekly business review', '每周经营回顾', '每周一整理上周各品牌收入、支出、利润（仅事实数据）。', 'executive', null, 'AI-003', 'weekly', '08:00', '每周一 08:00', '保存周报', 'hq_rule_weekly_review', 3),
  ('kai_division_health', 'Dan School performance check', 'Dan School 业绩检查', '检查销售进度及收入下降，异常时建立调查任务。', 'dan_school', 'dan_school', 'AI-004', 'daily', '09:15', '进度落后目标 20% 以上，或近 7 天收入下降超过 50%', '建立调查任务', 'hq_rule_division_health', 10),
  ('luna_division_health', 'Dan Meditate performance check', 'Dan Meditate 业绩检查', '检查销售进度及收入下降，异常时建立调查任务。', 'dan_meditate', 'dan_meditate', 'AI-005', 'daily', '09:15', '进度落后目标 20% 以上，或近 7 天收入下降超过 50%', '建立调查任务', 'hq_rule_division_health', 11),
  ('sage_division_health', 'Dan Service performance check', 'Dan Service 业绩检查', '检查销售进度及收入下降，异常时建立调查任务。', 'dan_service', 'dan_service', 'AI-006', 'daily', '09:15', '进度落后目标 20% 以上，或近 7 天收入下降超过 50%', '建立调查任务', 'hq_rule_division_health', 12),
  ('amber_division_health', 'Dan Merchandise performance check', 'Dan Merchandise 业绩检查', '检查销售进度及收入下降，异常时建立调查任务。', 'dan_merchandise', 'dan_merchandise', 'AI-007', 'daily', '09:15', '进度落后目标 20% 以上，或近 7 天收入下降超过 50%', '建立调查任务', 'hq_rule_division_health', 13),
  ('alex_sales_targets', 'Revenue target tracking', '销售目标追踪', '检查各品牌是否已设定月度销售目标。', 'revenue_sales', null, 'AI-010', 'weekly', '09:30', '有品牌未设定目标', '提醒 Founder 设定', 'hq_rule_sales_targets', 20),
  ('felix_receivables', 'Outstanding invoice reminder', '应收 / 应付提醒', '逾期销售发票及 3 天内到期的供应商发票。', 'finance', null, 'AI-021', 'daily', '09:30', '发票逾期或供应商发票即将到期', '每张发票一项跟进任务（AI 不会自行付款或发信息）', 'hq_rule_receivables', 30),
  ('ivy_missing_receipts', 'Missing receipt detection', '缺失收据检查', '已批准但超过 7 天仍没有收据的支出；等待批准超过 3 天的支出 / 报销。', 'finance', null, 'AI-022', 'daily', '10:00', '缺收据或审批延迟', '建立跟进任务', 'hq_rule_missing_receipts', 31),
  ('olivia_company_profile', 'Company records check', '公司资料完整检查', '检查发票及会计需要的公司资料是否齐全。', 'administration', null, 'AI-008', 'weekly', '10:00', '公司资料有缺漏', '建立补齐任务', 'hq_rule_company_profile', 40),
  ('bella_customer_contact', 'Customer data missing', '客户资料缺失提醒', '未付发票的客户没有电话或电邮时提醒补充。', 'customer_service', null, 'AI-018', 'daily', '10:30', '未付发票客户缺联系方式', '建立补充资料任务', 'hq_rule_customer_contact', 50),
  ('vera_duplicates', 'Duplicate & risk check', '重复记录及风险检查', '可能重复的支出 / 收入；管理帐号未开启两步验证。', 'system_security', null, 'AI-029', 'daily', '11:00', '发现可能重复或安全风险', '建立风险任务，通知 Founder', 'hq_rule_duplicates', 60),
  ('byte_automation_health', 'Automation error escalation', '自动化健康检查', '检查自动化失败及定时器是否正常运行。', 'system_security', null, 'AI-025', 'hourly', '00:00', '自动化失败或定时器停止', '建立紧急任务', 'hq_rule_automation_health', 61)
) as v(code, name, name_zh, description_zh, category, division, agent, frequency, run_at, conditions_zh, actions_zh, handler, sort_order);
update public.hq_automations set next_run_at = public.hq_next_run(frequency, run_at, now()) where status = 'enabled';

-- Library templates (from the spec). Not built yet or waiting for an integration → shown as 未启用, never "running".
insert into public.hq_automations (code, name, name_zh, category, division_id, agent_id, frequency, ai_tier, requires, status, sort_order)
select 'tpl_' || lpad(row_number() over ()::text, 3, '0'), v.name_zh, v.name_zh, v.category, (select id from public.business_divisions where code = v.division),
       (select id from public.ai_agents where employee_code = v.agent), v.frequency, v.ai_tier, v.requires, 'not_enabled', 500 + (row_number() over ())::int
from (values
  -- Revenue & sales
  ('每日销售统计', 'revenue_sales', null, 'AI-003', 'daily', 0, array['已包含在每日简报']),
  ('销售下降分析（AI 原因分析）', 'revenue_sales', null, 'AI-003', 'event', 2, array['AI 文字模型']),
  ('未确认报价跟进', 'revenue_sales', null, 'AI-011', 'daily', 0, array['报价模块']),
  ('Abandoned Checkout Recovery', 'revenue_sales', null, 'AI-012', 'event', 1, array['网店接入', 'WhatsApp']),
  ('会员续费提醒', 'revenue_sales', 'dan_meditate', 'AI-012', 'daily', 0, array['会员系统接入', 'WhatsApp']),
  ('销售机会识别', 'revenue_sales', null, 'AI-010', 'weekly', 2, array['AI 文字模型', 'CRM']),
  ('法会报名表现分析', 'revenue_sales', 'dan_service', 'AI-006', 'weekly', 0, array['预约系统接入']),
  ('Cross-Selling Recommendation', 'revenue_sales', null, 'AI-012', 'weekly', 2, array['AI 文字模型', '订单数据']),
  -- Customer service
  ('自动识别客户咨询意图', 'customer_service', null, 'AI-019', 'event', 1, array['WhatsApp', 'AI 文字模型']),
  ('自动匹配正确品牌', 'customer_service', null, 'AI-019', 'event', 1, array['WhatsApp']),
  ('自动回答已批准 FAQ', 'customer_service', null, 'AI-019', 'event', 1, array['WhatsApp', '知识库内容']),
  ('客户长时间未获回复提醒', 'customer_service', null, 'AI-018', 'hourly', 0, array['客户收件箱']),
  ('投诉识别及升级处理', 'customer_service', null, 'AI-018', 'event', 1, array['客户收件箱', 'AI 文字模型']),
  ('服务完成后满意度调查', 'customer_service', 'dan_service', 'AI-020', 'event', 0, array['WhatsApp', '预约系统接入']),
  -- Marketing
  ('Weekly Content Calendar', 'marketing', null, 'AI-013', 'weekly', 2, array['内容模块', 'AI 文字模型']),
  ('法会宣传计划', 'marketing', 'dan_service', 'AI-013', 'event', 2, array['内容模块', 'AI 文字模型']),
  ('新产品 / 游戏更新宣传', 'marketing', null, 'AI-014', 'event', 2, array['内容模块', 'AI 文字模型']),
  ('节日营销内容', 'marketing', null, 'AI-014', 'monthly', 2, array['内容模块', 'AI 文字模型']),
  ('Social Media Performance Report', 'marketing', null, 'AI-017', 'weekly', 0, array['社交媒体接入']),
  ('Campaign ROI Analysis', 'marketing', null, 'AI-017', 'monthly', 2, array['社交媒体接入', '广告数据']),
  ('发布前品牌质量审核', 'marketing', null, 'AI-029', 'event', 2, array['内容模块', 'AI 文字模型']),
  -- Finance
  ('Receipt OCR（AI 读收据）', 'finance', null, 'AI-022', 'event', 1, array['AI 文字模型']),
  ('Invoice Payment Matching', 'finance', null, 'AI-022', 'daily', 0, array['银行对账数据']),
  ('Founder Advance Tracking', 'finance', null, 'AI-022', 'weekly', 0, array['开发中']),
  ('Monthly Accountant Package 提醒', 'finance', null, 'AI-023', 'monthly', 0, array['开发中']),
  ('Cash Flow Alert', 'finance', null, 'AI-021', 'daily', 0, array['开发中']),
  ('Budget Variance Detection', 'finance', null, 'AI-021', 'monthly', 0, array['预算模块']),
  ('Subscription Cost Review', 'finance', null, 'AI-008', 'monthly', 0, array['订阅清单']),
  -- Administration
  ('公司文件 / 合同到期提醒', 'administration', null, 'AI-008', 'daily', 0, array['文件管理模块']),
  ('软件订阅续费提醒', 'administration', null, 'AI-008', 'daily', 0, array['订阅清单']),
  ('会议安排', 'administration', null, 'AI-001', 'event', 1, array['AI 会议系统（Phase 3）']),
  ('SOP Review', 'administration', null, 'AI-008', 'monthly', 2, array['AI 文字模型']),
  ('Shift Handover 交接', 'administration', null, 'AI-001', 'daily', 0, array['Phase 3']),
  -- Dan School
  ('玩家活跃度监控', 'dan_school', 'dan_school', 'AI-004', 'daily', 0, array['Dan School 游戏接入']),
  ('游戏充值异常提醒', 'dan_school', 'dan_school', 'AI-004', 'hourly', 0, array['Dan School 游戏接入']),
  ('玩家流失趋势分析', 'dan_school', 'dan_school', 'AI-004', 'weekly', 0, array['Dan School 游戏接入']),
  ('游戏活动策划', 'dan_school', 'dan_school', 'AI-004', 'monthly', 2, array['AI 文字模型']),
  ('Bug Report Classification', 'dan_school', 'dan_school', 'AI-026', 'event', 1, array['Bug 回报渠道', 'AI 文字模型']),
  ('Game Economy Monitoring', 'dan_school', 'dan_school', 'AI-004', 'daily', 0, array['Dan School 游戏接入']),
  ('游戏更新公告草稿', 'dan_school', 'dan_school', 'AI-014', 'event', 2, array['AI 文字模型']),
  ('新手玩家体验分析', 'dan_school', 'dan_school', 'AI-004', 'weekly', 0, array['Dan School 游戏接入']),
  ('Payment Gateway 状态监控', 'dan_school', 'dan_school', 'AI-024', 'hourly', 0, array['Stripe 接入']),
  -- Dan Meditate
  ('每日活动提醒', 'dan_meditate', 'dan_meditate', 'AI-005', 'daily', 0, array['Dan Meditate 网站接入', 'WhatsApp']),
  ('共修活动安排', 'dan_meditate', 'dan_meditate', 'AI-005', 'weekly', 0, array['Dan Meditate 网站接入']),
  ('会员活跃度检查', 'dan_meditate', 'dan_meditate', 'AI-005', 'daily', 0, array['Dan Meditate 网站接入']),
  ('课程完成率分析', 'dan_meditate', 'dan_meditate', 'AI-005', 'weekly', 0, array['Dan Meditate 网站接入']),
  ('Meditation Content Planning', 'dan_meditate', 'dan_meditate', 'AI-005', 'weekly', 2, array['AI 文字模型']),
  -- Dan Service
  ('预约确认提醒', 'dan_service', 'dan_service', 'AI-006', 'daily', 0, array['预约系统接入', 'WhatsApp']),
  ('订金跟进', 'dan_service', 'dan_service', 'AI-006', 'daily', 0, array['预约系统接入']),
  ('法会报名资料检查', 'dan_service', 'dan_service', 'AI-009', 'daily', 0, array['预约系统接入']),
  ('报名名单汇总', 'dan_service', 'dan_service', 'AI-006', 'daily', 0, array['预约系统接入']),
  ('客户付款核对', 'dan_service', 'dan_service', 'AI-021', 'daily', 0, array['预约系统接入']),
  ('师傅行程冲突提醒', 'dan_service', 'dan_service', 'AI-006', 'hourly', 0, array['日历接入']),
  ('每场法会收支汇总', 'dan_service', 'dan_service', 'AI-021', 'event', 0, array['法会活动标记（开发中）']),
  -- Dan Merchandise
  ('Low Stock / Out-of-Stock Alert', 'dan_merchandise', 'dan_merchandise', 'AI-028', 'hourly', 0, array['网店 / 库存接入']),
  ('未发货订单检查', 'dan_merchandise', 'dan_merchandise', 'AI-028', 'daily', 0, array['网店 / 库存接入']),
  ('物流异常提醒', 'dan_merchandise', 'dan_merchandise', 'AI-028', 'daily', 0, array['物流接入']),
  ('商品补货建议', 'dan_merchandise', 'dan_merchandise', 'AI-027', 'weekly', 0, array['网店 / 库存接入']),
  ('供应商价格变化检查', 'dan_merchandise', 'dan_merchandise', 'AI-027', 'weekly', 0, array['供应商资料']),
  ('商品利润分析', 'dan_merchandise', 'dan_merchandise', 'AI-007', 'monthly', 0, array['商品成本数据']),
  ('退换货处理跟进', 'dan_merchandise', 'dan_merchandise', 'AI-007', 'daily', 0, array['网店 / 库存接入']),
  -- System & security
  ('Website Uptime Monitoring', 'system_security', null, 'AI-024', 'hourly', 0, array['外部监控服务']),
  ('Database Backup Monitoring', 'system_security', null, 'AI-024', 'daily', 0, array['备份已暂停']),
  ('Integration Health Check', 'system_security', null, 'AI-025', 'hourly', 0, array['尚无已接入的第三方服务']),
  ('AI Budget Monitoring', 'system_security', null, 'AI-025', 'hourly', 0, array['AI 文字模型'])
) as v(name_zh, category, division, agent, frequency, ai_tier, requires);

-- ---------------------------------------------------------------------
-- No deletes on operational history; audit trail on configuration
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['hq_tasks', 'hq_task_events', 'hq_approval_requests', 'hq_automation_runs', 'hq_ai_usage_logs', 'hq_knowledge_versions', 'hq_briefings', 'business_divisions', 'ai_agents', 'hq_automations'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function public.prevent_delete()', t || '_no_delete', t);
  end loop;
  foreach t in array array['business_divisions', 'ai_agents', 'hq_departments', 'hq_automations', 'hq_approval_requests', 'hq_knowledge_docs', 'hq_ai_settings', 'feature_flags', 'hq_integrations', 'hq_tools'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Row-level security. HQ is a management area: Owner + Finance admin.
-- Founder-only decisions (agent HR, automations on/off, AI budget, approvals) need Owner.
-- ---------------------------------------------------------------------
alter table public.feature_flags enable row level security;
alter table public.business_divisions enable row level security;
alter table public.hq_departments enable row level security;
alter table public.hq_tools enable row level security;
alter table public.ai_agents enable row level security;
alter table public.ai_agent_memory enable row level security;
alter table public.hq_tasks enable row level security;
alter table public.hq_task_events enable row level security;
alter table public.hq_approval_requests enable row level security;
alter table public.hq_knowledge_docs enable row level security;
alter table public.hq_knowledge_versions enable row level security;
alter table public.hq_ai_settings enable row level security;
alter table public.hq_ai_usage_logs enable row level security;
alter table public.hq_integrations enable row level security;
alter table public.hq_automations enable row level security;
alter table public.hq_automation_runs enable row level security;
alter table public.hq_briefings enable row level security;

create policy feature_flags_select on public.feature_flags for select to authenticated using (public.is_active_user());
create policy feature_flags_update on public.feature_flags for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

-- divisions: everyone active can read names (expense form); admins manage
create policy business_divisions_select on public.business_divisions for select to authenticated using (public.is_active_user());
create policy business_divisions_insert on public.business_divisions for insert to authenticated with check (public.is_finance());
create policy business_divisions_update on public.business_divisions for update to authenticated using (public.is_finance()) with check (public.is_finance());

create policy hq_departments_select on public.hq_departments for select to authenticated using (public.is_finance());
create policy hq_departments_update on public.hq_departments for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
create policy hq_tools_select on public.hq_tools for select to authenticated using (public.is_finance());

create policy ai_agents_select on public.ai_agents for select to authenticated using (public.is_finance());
create policy ai_agents_insert on public.ai_agents for insert to authenticated with check (public.has_role('owner'));
create policy ai_agents_update on public.ai_agents for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

create policy ai_agent_memory_select on public.ai_agent_memory for select to authenticated using (public.is_finance());
create policy ai_agent_memory_insert on public.ai_agent_memory for insert to authenticated with check (public.is_finance() and created_by = auth.uid());
create policy ai_agent_memory_delete on public.ai_agent_memory for delete to authenticated using (public.has_role('owner'));

create policy hq_tasks_select on public.hq_tasks for select to authenticated using (public.is_finance() or assignee_user_id = auth.uid());
create policy hq_tasks_insert on public.hq_tasks for insert to authenticated with check (public.is_finance() and created_by = auth.uid());
create policy hq_tasks_update on public.hq_tasks for update to authenticated
  using (public.is_finance() or assignee_user_id = auth.uid()) with check (public.is_finance() or assignee_user_id = auth.uid());

create policy hq_task_events_select on public.hq_task_events for select to authenticated using (exists (select 1 from public.hq_tasks t where t.id = task_id));
create policy hq_task_events_insert on public.hq_task_events for insert to authenticated
  with check (kind = 'comment' and actor_user_id = auth.uid() and exists (select 1 from public.hq_tasks t where t.id = task_id));

create policy hq_approvals_select on public.hq_approval_requests for select to authenticated using (public.is_finance());
create policy hq_approvals_insert on public.hq_approval_requests for insert to authenticated with check (public.is_finance());
create policy hq_approvals_update on public.hq_approval_requests for update to authenticated using (public.is_finance()) with check (public.is_finance());

create policy hq_knowledge_select on public.hq_knowledge_docs for select to authenticated using (
  case access_level when 'all_staff' then public.is_active_user() when 'management' then public.is_finance()
                    when 'finance' then public.is_finance() else public.has_role('owner') end);
create policy hq_knowledge_insert on public.hq_knowledge_docs for insert to authenticated with check (public.is_finance());
create policy hq_knowledge_update on public.hq_knowledge_docs for update to authenticated using (public.is_finance()) with check (public.is_finance());
create policy hq_knowledge_versions_select on public.hq_knowledge_versions for select to authenticated
  using (exists (select 1 from public.hq_knowledge_docs d where d.id = doc_id));

create policy hq_ai_settings_select on public.hq_ai_settings for select to authenticated using (public.is_finance());
create policy hq_ai_settings_update on public.hq_ai_settings for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
create policy hq_ai_usage_select on public.hq_ai_usage_logs for select to authenticated using (public.is_finance());

create policy hq_integrations_select on public.hq_integrations for select to authenticated using (public.is_finance());
create policy hq_integrations_update on public.hq_integrations for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

create policy hq_automations_select on public.hq_automations for select to authenticated using (public.is_finance());
create policy hq_automations_update on public.hq_automations for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
create policy hq_automation_runs_select on public.hq_automation_runs for select to authenticated using (public.is_finance());

create policy hq_briefings_select on public.hq_briefings for select to authenticated using (public.is_finance());

-- ---------------------------------------------------------------------
-- Data API grants (new Supabase projects don't grant automatically — see 0008)
-- ---------------------------------------------------------------------
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to service_role;
revoke all on all tables in schema public from anon;
grant execute on function public.hq_agent_can(uuid, text) to authenticated;
grant execute on function public.hq_run_automation(text, boolean, text) to authenticated;
grant execute on function public.division_performance(date, date) to authenticated;
grant execute on function public.hq_next_run(text, time, timestamptz) to authenticated;
grant execute on function public.hq_build_briefing(date) to authenticated;
-- trigger functions run as the table writer
grant execute on function public.hq_tasks_before() to authenticated;
grant execute on function public.hq_tasks_after() to authenticated;
grant execute on function public.hq_approvals_before() to authenticated;
grant execute on function public.hq_approvals_after() to authenticated;
grant execute on function public.hq_knowledge_before() to authenticated;
grant execute on function public.hq_automations_guard() to authenticated;
-- rule handlers & the scheduler entry point are server-only
revoke execute on function public.hq_run_due_automations() from public, anon, authenticated;
do $$
declare fn text;
begin
  foreach fn in array array['hq_rule_division_health', 'hq_rule_sales_targets', 'hq_rule_receivables', 'hq_rule_missing_receipts', 'hq_rule_task_backlog',
                            'hq_rule_duplicates', 'hq_rule_company_profile', 'hq_rule_customer_contact', 'hq_rule_automation_health',
                            'hq_rule_daily_briefing', 'hq_rule_weekly_review'] loop
    execute format('revoke execute on function public.%I(uuid, boolean) from public, anon, authenticated', fn);
  end loop;
end $$;
revoke execute on function public.hq_build_briefing(date) from public, anon;

-- ---------------------------------------------------------------------
-- Free 24/7 server scheduler: Supabase pg_cron, every 15 minutes.
-- Runs on the database server, so it keeps working with the website closed.
-- If pg_cron is unavailable the rest of this migration still applies.
-- ---------------------------------------------------------------------
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('dk-hq-automations', '*/15 * * * *', 'select public.hq_run_due_automations()');
exception when others then
  raise notice 'pg_cron not available (%). Automations can still be run manually.', sqlerrm;
end $$;

-- ===== 20261216000010_hq_meetings.sql =====
-- =====================================================================
-- DK AI Headquarters — 0010 Phase 3 (part 1): meeting engine + shift handover
-- Meetings and handovers are prepared from real records by SQL rules
-- (Tier 0, no paid AI). Action items become tracked tasks; items that are
-- already open as tasks are linked instead of duplicated. Meetings with
-- nothing to discuss are cancelled automatically.
-- =====================================================================

alter table public.hq_automations drop constraint if exists hq_automations_frequency_check;
alter table public.hq_automations add constraint hq_automations_frequency_check
  check (frequency in ('hourly', 'daily', 'weekly', 'monthly', 'shift', 'event', 'manual'));

create table public.hq_meetings (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique,
  kind text not null check (kind in ('executive', 'administration', 'sales', 'creative', 'finance', 'technology', 'cross_department')),
  title text not null,
  objective text,
  room_code text,
  status text not null default 'in_progress' check (status in ('scheduled', 'in_progress', 'completed', 'cancelled')),
  mode text not null default 'rule' check (mode in ('rule', 'ai')),
  chair_agent_id uuid references public.ai_agents(id),
  participant_ids uuid[] not null default '{}',
  agenda jsonb not null default '[]',
  supporting_data jsonb not null default '{}',
  decisions jsonb not null default '[]',
  risks jsonb not null default '[]',
  minutes text,
  approval_required boolean not null default false,
  cancel_reason text,
  automation_id uuid references public.hq_automations(id),
  started_at timestamptz,
  ended_at timestamptz,
  ai_cost_usd numeric(10,4) not null default 0,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hq_meetings_time_idx on public.hq_meetings (created_at desc);
create trigger hq_meetings_updated_at before update on public.hq_meetings for each row execute function public.set_updated_at();

create table public.hq_meeting_messages (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.hq_meetings(id),
  agent_id uuid references public.ai_agents(id),
  purpose text not null check (purpose in ('share_result', 'request_information', 'report_exception', 'delegate_task', 'request_approval', 'decision', 'resolve_conflict', 'escalate_issue')),
  body text not null,
  task_id uuid references public.hq_tasks(id),
  created_at timestamptz not null default clock_timestamp()
);
create index hq_meeting_messages_meeting_idx on public.hq_meeting_messages (meeting_id, created_at);

alter table public.hq_tasks add column meeting_id uuid references public.hq_meetings(id);
create index hq_tasks_meeting_idx on public.hq_tasks (meeting_id) where meeting_id is not null;

create table public.hq_shift_handovers (
  id uuid primary key default gen_random_uuid(),
  for_date date not null,
  to_shift text not null check (to_shift in ('morning', 'evening', 'night')),
  from_shift text not null,
  title text not null,
  summary jsonb not null,
  body text not null,
  agent_id uuid references public.ai_agents(id),
  created_at timestamptz not null default now(),
  unique (for_date, to_shift)
);

-- ---------------------------------------------------------------------
-- Engine updates: 'shift' frequency, handler-written run messages, meeting close-out
-- ---------------------------------------------------------------------
create or replace function public.hq_next_run(p_frequency text, p_run_at time, p_from timestamptz default now()) returns timestamptz
language plpgsql stable set search_path = public as $$
declare
  v_local timestamp := p_from at time zone 'Asia/Kuala_Lumpur';
  v_next timestamp;
begin
  case p_frequency
    when 'hourly' then return date_trunc('hour', p_from) + interval '1 hour';
    when 'shift' then  -- shift changes at 00:00, 08:00 and 16:00 Malaysia time
      v_next := v_local::date + make_interval(hours => ((extract(hour from v_local)::int / 8) + 1) * 8);
    when 'daily' then
      v_next := v_local::date + p_run_at;
      if v_next <= v_local then v_next := v_next + interval '1 day'; end if;
    when 'weekly' then
      v_next := (date_trunc('week', v_local)::date + p_run_at);  -- Monday
      if v_next <= v_local then v_next := v_next + interval '7 days'; end if;
    when 'monthly' then
      v_next := (date_trunc('month', v_local)::date + p_run_at);
      if v_next <= v_local then v_next := (date_trunc('month', v_local) + interval '1 month')::date + p_run_at; end if;
    else return null;
  end case;
  return v_next at time zone 'Asia/Kuala_Lumpur';
end $$;

create or replace function public.hq_run_automation(p_code text, p_dry_run boolean default false, p_trigger text default 'manual') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.hq_automations;
  ag public.ai_agents;
  f public.hq_finding;
  v_run uuid;
  v_start timestamptz := clock_timestamp();
  v_key text;
  v_task uuid;
  v_created int := 0; v_updated int := 0; v_closed int := 0; v_findings int := 0;
  v_details jsonb := '[]';
  v_err text;
  v_msg text;
begin
  -- Manual runs need Finance/Owner; scheduled runs come from the server (no user).
  if auth.uid() is not null and not public.is_finance() then raise exception 'You do not have permission to do this'; end if;
  select * into a from public.hq_automations where code = p_code;
  if a.id is null then raise exception 'Unknown automation %', p_code; end if;
  if a.handler is null then raise exception '「%」尚未开发，不能执行', a.name_zh; end if;
  if cardinality(a.requires) > 0 then raise exception '「%」缺少接入：%', a.name_zh, array_to_string(a.requires, ', '); end if;
  if not p_dry_run and a.status <> 'enabled' then
    raise exception '「%」未启用。可以先用「测试运行」查看结果。', a.name_zh;
  end if;
  select * into ag from public.ai_agents where id = a.agent_id;

  begin
    -- Server-side permission check (not just a prompt): the responsible agent must be allowed to create tasks.
    if not p_dry_run and (ag.id is null or not public.hq_agent_can(ag.id, 'tasks.create')) then
      raise exception '负责员工 % 未启用或没有「创建内部任务」权限', coalesce(ag.name, '—');
    end if;
    perform set_config('hq.actor_agent', coalesce(ag.id::text, ''), true);
    perform set_config('hq.run_message', '', true);

    for f in execute format('select * from public.%I($1, $2)', a.handler) using a.id, p_dry_run loop
      v_findings := v_findings + 1;
      v_key := a.code || ':' || f.dedupe_key;
      if p_dry_run then
        v_details := v_details || jsonb_build_object('title', f.title, 'objective', f.objective, 'priority', f.priority, 'link', f.link);
        continue;
      end if;
      select id into v_task from public.hq_tasks where dedupe_key = v_key and status not in ('completed', 'cancelled', 'failed');
      if v_task is null then
        insert into public.hq_tasks (title, objective, division_id, department_id, assignee_agent_id, priority, due_date, source,
                                     automation_id, dedupe_key, link, created_by, created_by_agent_id, last_seen_at)
        values (f.title, f.objective, coalesce(f.division_id, a.division_id), ag.department_id, ag.id, coalesce(f.priority, 'normal'), f.due_date,
                'automation', a.id, v_key, f.link, null, ag.id, v_start);
        v_created := v_created + 1;
      else
        update public.hq_tasks set last_seen_at = v_start, occurrences = occurrences + 1, objective = f.objective, title = f.title,
               priority = case when f.priority = 'urgent' or (f.priority = 'high' and priority in ('low', 'normal')) then f.priority else priority end
        where id = v_task;
        v_updated := v_updated + 1;
      end if;
    end loop;

    if not p_dry_run then
      -- Conditions that disappeared: close untouched automation tasks (flagged auto_closed, excluded from KPIs).
      with closed as (
        update public.hq_tasks set status = 'completed', auto_closed = true, result = '条件已解除，系统自动关闭（' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'DD Mon HH24:MI') || '）'
        where automation_id = a.id and status in ('new', 'assigned') and last_seen_at < v_start
        returning 1)
      select count(*) into v_closed from closed;
    end if;

    v_msg := case when p_dry_run then format('测试运行：会产生 %s 项发现（未写入任何资料）', v_findings)
                  else format('发现 %s 项 · 新任务 %s · 更新 %s · 自动关闭 %s', v_findings, v_created, v_updated, v_closed) end;
    -- handlers that produce their own records (meetings, handovers) describe the result themselves
    if not p_dry_run then v_msg := coalesce(nullif(current_setting('hq.run_message', true), ''), v_msg); end if;
    insert into public.hq_automation_runs (automation_id, started_at, finished_at, status, trigger, findings, tasks_created, tasks_updated, tasks_closed, message, details, triggered_by)
    values (a.id, v_start, clock_timestamp(), case when p_dry_run then 'dry_run' else 'success' end, p_trigger, v_findings, v_created, v_updated, v_closed,
            v_msg, case when p_dry_run then v_details end, auth.uid())
    returning id into v_run;
    if not p_dry_run then
      update public.hq_automations set last_run_at = v_start, last_status = 'success', last_message = v_msg, last_error = null, consecutive_failures = 0,
             next_run_at = public.hq_next_run(frequency, run_at, v_start)
      where id = a.id;
    end if;
    return jsonb_build_object('ok', true, 'run_id', v_run, 'message', v_msg, 'findings', v_findings, 'details', v_details);
  exception when others then
    v_err := sqlerrm;
  end;

  -- Failure path (the block above was rolled back; nothing half-done is kept).
  insert into public.hq_automation_runs (automation_id, started_at, finished_at, status, trigger, message, error, triggered_by)
  values (a.id, v_start, clock_timestamp(), 'failed', p_trigger, '执行失败', v_err, auth.uid()) returning id into v_run;
  if not p_dry_run then
    update public.hq_automations set last_run_at = v_start, last_status = 'failed', last_error = v_err, consecutive_failures = consecutive_failures + 1,
           -- retry with exponential backoff (10, 20, 40 min…), then fall back to the normal schedule
           next_run_at = case when consecutive_failures + 1 <= retry_max then now() + (interval '10 minutes' * power(2, consecutive_failures))
                              else public.hq_next_run(frequency, run_at, now()) end
    where id = a.id returning * into a;
    if a.consecutive_failures >= greatest(a.retry_max, 1) then
      -- escalate once (de-duplicated) to BYTE and the Founder
      insert into public.hq_tasks (title, objective, department_id, assignee_agent_id, priority, source, dedupe_key, link, created_by, created_by_agent_id)
      select '自动化连续失败：' || a.name_zh, '已连续失败 ' || a.consecutive_failures || ' 次。最近错误：' || v_err, b.department_id, b.id, 'urgent', 'automation',
             'escalation:' || a.code, '/hq/automations/' || a.id, null, b.id
      from public.ai_agents b where b.employee_code = 'AI-025'
        and not exists (select 1 from public.hq_tasks t where t.dedupe_key = 'escalation:' || a.code and t.status not in ('completed', 'cancelled', 'failed'));
      if found then
        perform public.notify_users(array(select id from public.profiles where role = 'owner' and is_active), 'hq.automation_failed',
          '自动化连续失败：' || a.name_zh, v_err, '/hq/automations/' || a.id, 'hq_automation', a.id);
      end if;
    end if;
  end if;
  return jsonb_build_object('ok', false, 'run_id', v_run, 'error', v_err);
end $$;

create or replace function public.hq_run_due_automations() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  if not coalesce((select enabled from public.feature_flags where key = 'hq.scheduler'), false) then return 0; end if;
  for r in select code from public.hq_automations
           where status = 'enabled' and handler is not null and cardinality(requires) = 0 and (next_run_at is null or next_run_at <= now())
           order by next_run_at nulls first limit 20
  loop
    perform public.hq_run_automation(r.code, false, 'schedule');
    n := n + 1;
  end loop;
  -- meetings end when their time slot is over
  update public.hq_meetings set status = 'completed' where status = 'in_progress' and ended_at <= now();
  -- housekeeping: expire short-term agent memory
  delete from public.ai_agent_memory where kind = 'short_term' and expires_at < now();
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Meeting engine (rule mode). One automation per meeting type: meeting_<kind>.
-- Agenda = findings of the department's own rule checks (dry run) + key figures.
-- ---------------------------------------------------------------------
create or replace function public.hq_rule_meeting(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  a public.hq_automations;
  v_kind text;
  v_codes text[]; v_chair_code text; v_room text; v_title text; v_objective text; v_srcs text[];
  v_part uuid[]; v_chair uuid; v_nova uuid := (select id from public.ai_agents where employee_code = 'AI-001');
  v_src text; sa public.hq_automations; f public.hq_finding;
  v_items jsonb := '[]'; it jsonb; v_extra int := 0;
  v_meeting uuid; v_ref text; v_task uuid; v_owner uuid; v_speaker uuid; v_due date;
  v_created int := 0; v_linked int := 0; v_n int := 0;
  v_today date := public.my_today();
  v_data jsonb := '{}';
  v_decisions jsonb := '[]'; v_risks jsonb := '[]';
  v_minutes text;
  v_name text;
begin
  select * into a from public.hq_automations where id = p_automation;
  v_kind := replace(a.code, 'meeting_', '');
  case v_kind
    when 'executive' then
      v_codes := array['AI-001', 'AI-002', 'AI-003', 'AI-004', 'AI-005', 'AI-006', 'AI-007']; v_chair_code := 'AI-001'; v_room := 'f3_board';
      v_title := '管理层会议'; v_objective := '检视四大品牌表现、任务积压及需要 Founder 决定的事项。';
      v_srcs := array['kai_division_health', 'luna_division_health', 'sage_division_health', 'amber_division_health', 'atlas_task_backlog'];
    when 'sales' then
      v_codes := array['AI-010', 'AI-011', 'AI-012', 'AI-004', 'AI-005', 'AI-006', 'AI-007']; v_chair_code := 'AI-010'; v_room := 'f1_meeting';
      v_title := '销售会议'; v_objective := '根据实际销售数据检查目标进度、未付款客户及客户跟进。';
      v_srcs := array['alex_sales_targets', 'felix_receivables', 'bella_customer_contact'];
    when 'finance' then
      v_codes := array['AI-021', 'AI-022', 'AI-023']; v_chair_code := 'AI-021'; v_room := 'f3_board';
      v_title := '财务会议'; v_objective := '讨论应收款、缺漏凭证、重复记录及会计师进度。';
      v_srcs := array['felix_receivables', 'ivy_missing_receipts', 'vera_duplicates'];
    when 'administration' then
      v_codes := array['AI-008', 'AI-009']; v_chair_code := 'AI-008'; v_room := 'f3_board';
      v_title := '行政会议'; v_objective := '讨论公司资料、文件及行政待办。';
      v_srcs := array['olivia_company_profile'];
    when 'technology' then
      v_codes := array['AI-024', 'AI-025', 'AI-026']; v_chair_code := 'AI-024'; v_room := 'f2_meeting';
      v_title := '技术会议'; v_objective := '讨论自动化失败、系统问题及定时器状态。';
      v_srcs := array['byte_automation_health'];
    when 'creative' then
      v_codes := array['AI-013', 'AI-014', 'AI-015', 'AI-016', 'AI-017']; v_chair_code := 'AI-013'; v_room := 'f2_meeting';
      v_title := '创意会议'; v_objective := '讨论待处理的内容任务及品牌规范。';
      v_srcs := array[]::text[];
    else raise exception 'Unknown meeting type %', v_kind;
  end case;

  -- Only enabled employees attend; NOVA joins to coordinate when a team is too small.
  select coalesce(array_agg(id order by sort_order), '{}') into v_part from public.ai_agents where employee_code = any(v_codes) and activation = 'active';
  if cardinality(v_part) < 2 and not (v_nova = any(v_part)) then v_part := v_part || v_nova; end if;
  select id into v_chair from public.ai_agents where employee_code = v_chair_code and activation = 'active';
  v_chair := coalesce(v_chair, v_part[1]);

  -- Agenda from the department's own checks (read-only dry runs; nothing is written by them).
  foreach v_src in array v_srcs loop
    select * into sa from public.hq_automations where code = v_src and handler is not null;
    continue when sa.id is null;
    for f in execute format('select * from public.%I($1, true)', sa.handler) using sa.id loop
      v_n := v_n + 1;
      v_items := v_items || jsonb_build_object('key', v_src || ':' || f.dedupe_key, 'title', f.title, 'detail', f.objective, 'priority', coalesce(f.priority, 'normal'),
        'owner', coalesce(sa.agent_id, v_chair), 'automation_id', sa.id, 'division_id', f.division_id, 'link', f.link, 'due', f.due_date);
      if p_dry then return next f; end if;
    end loop;
    sa := null;
  end loop;

  -- Creative: open content work is the agenda.
  if v_kind = 'creative' then
    for f in select 'creative_task:' || t.id, '跟进内容任务：' || t.title, '任务 ' || t.ref_no || ' 仍未完成（' || t.status || '）。', t.division_id, t.priority, '/hq/tasks/' || t.id, t.due_date
             from public.hq_tasks t join public.hq_departments d on d.id = t.department_id
             where d.code = 'creative_studio' and t.status not in ('completed', 'cancelled', 'failed') order by t.created_at limit 10 loop
      v_n := v_n + 1;
      v_items := v_items || jsonb_build_object('key', f.dedupe_key, 'title', f.title, 'detail', f.objective, 'priority', f.priority, 'owner', v_chair, 'existing', true, 'link', f.link);
      if p_dry then return next f; end if;
    end loop;
  end if;
  if p_dry then return; end if;

  -- Keep meetings short: the 12 most important items; the rest stay with their own automations.
  if v_n > 12 then
    v_extra := v_n - 12;
    select jsonb_agg(x order by case x->>'priority' when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end, ord)
      into v_items from (select x, ord from jsonb_array_elements(v_items) with ordinality as e(x, ord)
                         order by case x->>'priority' when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end, ord limit 12) q;
    v_n := 12;
  end if;
  -- Whoever owns an agenda item attends (if enabled).
  v_part := v_part || coalesce((select array_agg(distinct ag.id) from jsonb_array_elements(v_items) x join public.ai_agents ag on ag.id = (x->>'owner')::uuid
                                where ag.activation = 'active' and not (ag.id = any(v_part))), '{}');

  if v_kind in ('executive', 'sales', 'finance') then v_data := public.hq_build_briefing(v_today); end if;
  if v_kind = 'technology' then
    v_data := jsonb_build_object(
      'runs_24h', (select count(*) from public.hq_automation_runs where started_at > now() - interval '24 hours' and status = 'success'),
      'failures_24h', (select count(*) from public.hq_automation_runs where started_at > now() - interval '24 hours' and status = 'failed'),
      'failing_now', (select count(*) from public.hq_automations where status = 'enabled' and consecutive_failures > 0));
  end if;
  if v_kind = 'administration' then
    v_data := jsonb_build_object('knowledge_drafts', (select count(*) from public.hq_knowledge_docs where status = 'draft'),
      'open_admin_tasks', (select count(*) from public.hq_tasks t join public.hq_departments d on d.id = t.department_id where d.code = 'administration' and t.status not in ('completed', 'cancelled', 'failed')));
  end if;

  -- Nothing to discuss → cancel (no AI, no noise).
  if v_n = 0 then
    -- One cancelled record per meeting type per day is enough.
    select ref_no into v_ref from public.hq_meetings where kind = v_kind and status = 'cancelled' and created_at::date = now()::date limit 1;
    if v_ref is not null then
      perform set_config('hq.run_message', v_ref || ' 已取消：仍然没有待讨论事项', true);
      return;
    end if;
    v_ref := public.next_ref('MTG', v_today);
    insert into public.hq_meetings (ref_no, kind, title, objective, room_code, status, chair_agent_id, participant_ids, supporting_data, cancel_reason, automation_id, created_by)
    values (v_ref, v_kind, v_title || ' · ' || to_char(v_today, 'DD Mon'), v_objective, v_room, 'cancelled', v_chair, v_part, v_data,
            '没有新数据或待决事项，会议自动取消（不消耗 AI）。', p_automation, null);
    perform set_config('hq.run_message', v_ref || ' 自动取消：没有待讨论事项', true);
    return;
  end if;

  v_ref := public.next_ref('MTG', v_today);
  insert into public.hq_meetings (ref_no, kind, title, objective, room_code, status, chair_agent_id, participant_ids, agenda, supporting_data, automation_id, started_at, ended_at, created_by)
  values (v_ref, v_kind, v_title || ' · ' || to_char(v_today, 'DD Mon'), v_objective, v_room, 'in_progress', v_chair, v_part, v_items, v_data, p_automation,
          now(), now() + interval '10 minutes', null)
  returning id into v_meeting;

  insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
  values (v_meeting, v_chair, 'share_result', format('会议开始。目的：%s 今天有 %s 项议题（全部来自系统记录）。', v_objective, v_n));
  if v_data ? 'mtd_revenue' then
    insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
    values (v_meeting, coalesce((select id from public.ai_agents where employee_code in ('AI-003', 'AI-021') and id = any(v_part) order by employee_code limit 1), v_chair), 'share_result',
      format('本月累计收入 RM %s，已批准支出 RM %s；昨日收入 RM %s。待处理：Founder 审批 %s 项、逾期发票 %s 张。',
        to_char((v_data->>'mtd_revenue')::numeric, 'FM999,999,990.00'), to_char((v_data->>'mtd_expenses')::numeric, 'FM999,999,990.00'),
        to_char((v_data->>'yesterday_revenue')::numeric, 'FM999,999,990.00'),
        (v_data->'action_required'->>'hq_approvals'), (v_data->'action_required'->>'overdue_invoices')));
  end if;
  if v_data ? 'runs_24h' then
    insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
    values (v_meeting, coalesce((select id from public.ai_agents where employee_code = 'AI-025' and id = any(v_part)), v_chair), 'share_result',
      format('过去 24 小时自动化成功 %s 次、失败 %s 次；目前有 %s 个自动化处于失败状态。', v_data->>'runs_24h', v_data->>'failures_24h', v_data->>'failing_now'));
  end if;

  -- Each agenda item: the responsible employee reports it, the chair assigns it as a tracked task.
  for it in select * from jsonb_array_elements(v_items) loop
    v_owner := (it->>'owner')::uuid;
    v_speaker := case when v_owner = any(v_part) then v_owner else v_chair end;
    insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
    values (v_meeting, v_speaker, 'report_exception', (it->>'title') || coalesce('：' || split_part(it->>'detail', E'\n', 1), ''));

    select id into v_task from public.hq_tasks where dedupe_key = it->>'key' and status not in ('completed', 'cancelled', 'failed');
    if v_task is null and (it->>'existing')::boolean is true then
      v_task := (regexp_replace(it->>'key', '^creative_task:', ''))::uuid;
    end if;
    v_due := coalesce((it->>'due')::date, v_today + case it->>'priority' when 'urgent' then 1 when 'high' then 2 else 5 end);
    if v_task is null then
      insert into public.hq_tasks (title, objective, division_id, department_id, assignee_agent_id, priority, due_date, source, automation_id, dedupe_key, link,
                                   created_by, created_by_agent_id, last_seen_at, meeting_id)
      values (it->>'title', it->>'detail', (it->>'division_id')::uuid, (select department_id from public.ai_agents where id = v_owner), v_owner, it->>'priority', v_due,
              'meeting', (it->>'automation_id')::uuid, it->>'key', it->>'link', null, v_chair, clock_timestamp(), v_meeting)
      returning id into v_task;
      v_created := v_created + 1;
    else
      update public.hq_tasks set meeting_id = coalesce(meeting_id, v_meeting) where id = v_task;
      insert into public.hq_task_events (task_id, kind, body, actor_agent_id) values (v_task, 'comment', '在 ' || v_ref || ' ' || v_title || '中讨论，继续跟进。', v_chair);
      v_linked := v_linked + 1;
    end if;
    select name into v_name from public.ai_agents where id = v_owner;
    insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body, task_id)
    values (v_meeting, v_chair, 'delegate_task', format('决定：由 %s 负责「%s」，期限 %s。', v_name, it->>'title', to_char(v_due, 'DD Mon')), v_task);
    v_decisions := v_decisions || jsonb_build_object('text', format('由 %s 负责：%s', v_name, it->>'title'), 'owner', v_owner, 'task_id', v_task, 'due', v_due);
    if it->>'priority' in ('urgent', 'high') then v_risks := v_risks || jsonb_build_object('text', it->>'title', 'priority', it->>'priority'); end if;
    v_task := null;
  end loop;

  insert into public.hq_meeting_messages (meeting_id, agent_id, purpose, body)
  values (v_meeting, v_chair, 'share_result', format('会议结束：%s 项行动（新任务 %s，合并已有任务 %s）。%sNOVA 会追踪完成情况。', v_n, v_created, v_linked, case when v_extra > 0 then '另有 ' || v_extra || ' 项较次要事项由各自动化规则继续处理。' else '' end));

  select string_agg(format('%s. %s', rn, d->>'text'), E'\n') into v_minutes
  from (select d, row_number() over () rn from jsonb_array_elements(v_decisions) d) x;
  update public.hq_meetings set decisions = v_decisions, risks = v_risks, approval_required = exists (select 1 from jsonb_array_elements(v_risks) r where r->>'priority' = 'urgent'),
         minutes = format(E'%s\n参加：%s\n\n决定及行动项：\n%s', v_objective,
                          (select string_agg(name, '、' order by sort_order) from public.ai_agents where id = any(v_part)), v_minutes)
  where id = v_meeting;

  perform set_config('hq.run_message', format('%s %s：%s 项议题 · 新任务 %s · 合并已有 %s', v_ref, v_title, v_n, v_created, v_linked), true);
  return;
end $$;

-- ---------------------------------------------------------------------
-- Shift handover at 00:00 / 08:00 / 16:00 (Malaysia time)
-- ---------------------------------------------------------------------
create or replace function public.hq_rule_shift_handover(p_automation uuid, p_dry boolean) returns setof public.hq_finding
language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp := now() at time zone 'Asia/Kuala_Lumpur';
  v_h int := extract(hour from v_local)::int;
  v_to text := case when v_h >= 16 then 'evening' when v_h >= 8 then 'morning' else 'night' end;
  v_from text := case v_to when 'morning' then 'night' when 'evening' then 'morning' else 'evening' end;
  v_label text := case v_to when 'morning' then '早班' when 'evening' then '晚班' else '夜班' end;
  v_from_label text := case v_from when 'morning' then '早班' when 'evening' then '晚班' else '夜班' end;
  v_since timestamptz := coalesce((select max(created_at) from public.hq_shift_handovers), now() - interval '8 hours');
  v_today date := public.my_today();
  v_sum jsonb;
  v_body text;
  v_urgent text;
  v_id uuid;
  f public.hq_finding;
begin
  select jsonb_build_object(
    'since', v_since,
    'open', (select count(*) from public.hq_tasks where status not in ('completed', 'cancelled', 'failed')),
    'created', (select count(*) from public.hq_tasks where created_at >= v_since),
    'completed', (select count(*) from public.hq_tasks where status = 'completed' and not auto_closed and completed_at >= v_since),
    'auto_resolved', (select count(*) from public.hq_tasks where auto_closed and completed_at >= v_since),
    'overdue', (select count(*) from public.hq_tasks where due_date < v_today and status not in ('completed', 'cancelled', 'failed')),
    'due_24h', (select count(*) from public.hq_tasks where due_date between v_today and v_today + 1 and status not in ('completed', 'cancelled', 'failed')),
    'waiting_approval', (select count(*) from public.hq_approval_requests where status = 'pending'),
    'blocked', (select count(*) from public.hq_tasks where status = 'blocked'),
    'failing_automations', (select count(*) from public.hq_automations where status = 'enabled' and consecutive_failures > 0),
    'meetings', (select count(*) from public.hq_meetings where created_at >= v_since and status <> 'cancelled'),
    'urgent', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'ref', t.ref_no, 'title', t.title, 'priority', t.priority, 'agent', a.name) order by t.priority = 'urgent' desc, t.created_at), '[]')
               from (select * from public.hq_tasks where priority in ('urgent', 'high') and status not in ('completed', 'cancelled', 'failed') order by created_at limit 8) t
               left join public.ai_agents a on a.id = t.assignee_agent_id)
  ) into v_sum;

  select string_agg(format('· %s %s（%s）', x->>'ref', x->>'title', coalesce(x->>'agent', '未分派')), E'\n') into v_urgent from jsonb_array_elements(v_sum->'urgent') x;
  v_body := format(E'%s → %s 交班\n本班新增任务 %s 项、完成 %s 项（另有 %s 项条件解除自动关闭）。\n目前未完成 %s 项，其中逾期 %s 项、24 小时内到期 %s 项、受阻 %s 项。\n等待 Founder 批准 %s 项；自动化失败 %s 个；本班会议 %s 场。%s',
    v_from_label, v_label, v_sum->>'created', v_sum->>'completed', v_sum->>'auto_resolved', v_sum->>'open', v_sum->>'overdue', v_sum->>'due_24h', v_sum->>'blocked',
    v_sum->>'waiting_approval', v_sum->>'failing_automations', v_sum->>'meetings', coalesce(E'\n\n需要优先处理：\n' || v_urgent, E'\n\n没有紧急或高优先事项。'));

  if p_dry then
    f := ('handover', v_label || '交班预览', v_body, null, 'normal', '/hq/meetings?tab=handover', null);
    return next f;
    return;
  end if;
  insert into public.hq_shift_handovers (for_date, to_shift, from_shift, title, summary, body, agent_id)
  values (v_today, v_to, v_from, format('%s交班 · %s', v_label, to_char(v_today, 'DD Mon')), v_sum, v_body, (select agent_id from public.hq_automations where id = p_automation))
  on conflict (for_date, to_shift) do update set summary = excluded.summary, body = excluded.body, created_at = now()
  returning id into v_id;
  -- Only the morning handover pings the Founder, and only when something is urgent (quiet hours otherwise).
  if v_to = 'morning' and jsonb_array_length(v_sum->'urgent') > 0 then
    perform public.notify_users(array(select id from public.profiles where role = 'owner' and is_active), 'hq.handover',
      'NOVA：夜班交接', format('有 %s 项紧急 / 高优先事项需要关注', jsonb_array_length(v_sum->'urgent')), '/hq/meetings?tab=handover', 'hq_handover', v_id);
  end if;
  perform set_config('hq.run_message', format('%s交班已整理：未完成 %s 项 · 紧急 %s 项', v_label, v_sum->>'open', jsonb_array_length(v_sum->'urgent')), true);
  return;
end $$;

-- ---------------------------------------------------------------------
-- Catalogue: meetings + shift handover (enabled, Tier 0)
-- ---------------------------------------------------------------------
insert into public.hq_automations (code, name, name_zh, description_zh, category, agent_id, frequency, run_at, conditions_zh, actions_zh, required_level, handler, status, sort_order)
select v.code, v.name, v.name_zh, v.description_zh, v.category, (select id from public.ai_agents where employee_code = v.agent),
       v.frequency, v.run_at::time, v.conditions_zh, v.actions_zh, 2, v.handler, 'enabled', v.sort_order
from (values
  ('meeting_executive', 'Executive meeting', '管理层会议', '用真实数据检视品牌表现、任务积压及待决事项，产生行动项。', 'executive', 'AI-001', 'daily', '09:30', '有品牌异常或任务积压才开会，否则自动取消', '会议纪要 + 行动项任务', 'hq_rule_meeting', 4),
  ('meeting_sales', 'Sales meeting', '销售会议', '检查销售目标、未付款客户及客户跟进。', 'revenue_sales', 'AI-010', 'daily', '10:00', '有销售待办才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 21),
  ('meeting_finance', 'Finance meeting', '财务会议', '讨论应收款、缺漏凭证、重复记录。', 'finance', 'AI-021', 'daily', '10:30', '有财务待办才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 36),
  ('meeting_administration', 'Administration meeting', '行政会议', '讨论公司资料及行政待办。', 'administration', 'AI-008', 'weekly', '11:00', '有行政待办才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 41),
  ('meeting_technology', 'Technology meeting', '技术会议', '讨论自动化失败及系统问题。', 'system_security', 'AI-025', 'daily', '11:30', '有系统问题才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 91),
  ('meeting_creative', 'Creative meeting', '创意会议', '讨论待处理的内容任务。', 'marketing', 'AI-013', 'weekly', '14:00', '有内容任务才开会', '会议纪要 + 行动项任务', 'hq_rule_meeting', 61),
  ('shift_handover', 'Shift handover', '交班整理', '每次换班整理未完成任务、紧急事项、待批准、系统异常。', 'administration', 'AI-001', 'shift', '00:00', '每天 00:00 / 08:00 / 16:00', '保存交班记录（早班有紧急事项时通知 Founder）', 'hq_rule_shift_handover', 5)
) as v(code, name, name_zh, description_zh, category, agent, frequency, run_at, conditions_zh, actions_zh, handler, sort_order);
update public.hq_automations set next_run_at = public.hq_next_run(frequency, run_at, now()) where handler in ('hq_rule_meeting', 'hq_rule_shift_handover');
-- the two library templates these replace
update public.hq_automations set requires = array['已由会议中心取代'], name_zh = name_zh || '（已由会议中心取代）'
where code like 'tpl_%' and name_zh in ('会议安排', 'Shift Handover 交接');
update public.feature_flags set enabled = true, description_zh = '自动会议、会议纪要、行动项及交班（规则模式，不消耗 AI）。' where key = 'hq.meetings';

-- ---------------------------------------------------------------------
-- Security
-- ---------------------------------------------------------------------
alter table public.hq_meetings enable row level security;
alter table public.hq_meeting_messages enable row level security;
alter table public.hq_shift_handovers enable row level security;
create policy hq_meetings_select on public.hq_meetings for select to authenticated using (public.is_finance());
create policy hq_meeting_messages_select on public.hq_meeting_messages for select to authenticated using (public.is_finance());
create policy hq_shift_handovers_select on public.hq_shift_handovers for select to authenticated using (public.is_finance());
grant select on public.hq_meetings, public.hq_meeting_messages, public.hq_shift_handovers to authenticated;
grant select, insert, update, delete on public.hq_meetings, public.hq_meeting_messages, public.hq_shift_handovers to service_role;
do $$
declare t text;
begin
  foreach t in array array['hq_meetings', 'hq_meeting_messages', 'hq_shift_handovers'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function public.prevent_delete()', t || '_no_delete', t);
  end loop;
end $$;
revoke execute on function public.hq_rule_meeting(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.hq_rule_shift_handover(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.hq_run_due_automations() from public, anon, authenticated;
