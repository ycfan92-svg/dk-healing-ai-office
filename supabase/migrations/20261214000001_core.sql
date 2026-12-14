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
