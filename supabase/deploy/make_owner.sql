-- Make an existing user the Owner. First create the user in
-- Supabase → Authentication → Users → Add user → Create new user (tick "Auto Confirm User").
-- Then replace the email below and run this in Supabase → SQL Editor.
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"role":"owner","is_director":true}'::jsonb
where email = 'YOUR-EMAIL@example.com';

-- Check: should return one row with role = owner
select email, role, is_director from public.profiles where email = 'YOUR-EMAIL@example.com';
