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
