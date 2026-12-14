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
