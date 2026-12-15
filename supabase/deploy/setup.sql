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
