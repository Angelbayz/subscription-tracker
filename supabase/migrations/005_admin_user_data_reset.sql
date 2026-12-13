-- Run this once in the Supabase SQL Editor.
-- Resets app data while preserving the Supabase Auth account and identity fields.
begin;

create or replace function public.admin_reset_user_app_data(target_user_id uuid)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  removed_count integer;
begin
  if target_user_id is null then
    raise exception 'A user ID is required.';
  end if;

  update public.profiles
  set email_reminders = false, theme = 'light', timezone = 'Asia/Manila'
  where id = target_user_id;
  if not found then
    raise exception 'User profile not found.';
  end if;

  delete from public.subscriptions where user_id = target_user_id;
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

revoke all on function public.admin_reset_user_app_data(uuid) from public, anon, authenticated;
grant execute on function public.admin_reset_user_app_data(uuid) to service_role;

commit;
