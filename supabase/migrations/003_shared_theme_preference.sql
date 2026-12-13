-- Run once after the current schema and any earlier migrations.
begin;

-- Keep existing users' local theme on first sign-in; the app will save it here.
alter table public.profiles
  add column if not exists theme text check (theme is null or theme in ('light', 'dark'));
alter table public.profiles alter column theme set default 'light';
grant update (theme) on public.profiles to authenticated;

commit;
