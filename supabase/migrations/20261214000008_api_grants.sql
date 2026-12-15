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
