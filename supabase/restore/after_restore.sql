-- Run AFTER restoring roles.sql + schema.sql + data.sql into a new Supabase project.
-- `supabase db dump` does not include triggers on the auth schema, so re-create them here.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
drop trigger if exists on_auth_user_app_metadata on auth.users;
create trigger on_auth_user_app_metadata after update of raw_app_meta_data on auth.users
  for each row execute function public.sync_role_from_app_metadata();
