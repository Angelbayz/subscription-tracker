-- Add private, unique usernames for account sign-in. Reminder delivery keeps
-- using the verified email stored by Supabase Auth.
begin;

alter table public.profiles add column if not exists username text;

do $$
declare
  user_row record;
  base_name text;
  candidate text;
  suffix integer;
begin
  for user_row in
    select p.id,
      coalesce(
        nullif(pg_catalog.btrim(pg_catalog.lower(pg_catalog.regexp_replace(
          coalesce(u.raw_user_meta_data ->> 'username', pg_catalog.split_part(coalesce(u.email, ''), '@', 1)),
          '[^a-z0-9_]', '', 'g'
        )), '_'), ''),
        'user'
      ) as base_name
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.username is null
    order by p.id
  loop
    base_name := pg_catalog.left(user_row.base_name, 32);
    if pg_catalog.length(base_name) < 3 or base_name !~ '^[a-z0-9]' then
      base_name := 'user';
    end if;
    candidate := base_name;
    suffix := 1;
    while exists (select 1 from public.profiles p where pg_catalog.lower(p.username) = candidate) loop
      candidate := pg_catalog.left(base_name, 31 - pg_catalog.length(suffix::text)) || '_' || suffix::text;
      suffix := suffix + 1;
    end loop;
    update public.profiles set username = candidate where id = user_row.id;
  end loop;
end;
$$;

alter table public.profiles alter column username set not null;
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format
  check (username ~ '^[a-z0-9][a-z0-9_]{2,31}$');
create unique index if not exists profiles_username_lower_unique
  on public.profiles (pg_catalog.lower(username));

create or replace function public.normalize_profile_username()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.username := pg_catalog.lower(pg_catalog.btrim(new.username));
  if new.username !~ '^[a-z0-9][a-z0-9_]{2,31}$' then
    raise exception 'Use 3-32 letters, numbers, or underscores for the username.';
  end if;
  return new;
end;
$$;
drop trigger if exists normalize_profile_username on public.profiles;
create trigger normalize_profile_username before insert or update of username on public.profiles
for each row execute function public.normalize_profile_username();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  chosen_timezone text := new.raw_user_meta_data ->> 'timezone';
  requested_username text := pg_catalog.lower(pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  username_base text;
  chosen_username text;
  suffix integer := 1;
begin
  if chosen_timezone is null or not exists (
    select 1 from pg_catalog.pg_timezone_names where name = chosen_timezone
  ) then
    chosen_timezone := 'Asia/Manila';
  end if;

  if requested_username <> '' then
    chosen_username := requested_username;
  else
    username_base := coalesce(
      nullif(pg_catalog.btrim(pg_catalog.lower(pg_catalog.regexp_replace(
        pg_catalog.split_part(coalesce(new.email, ''), '@', 1), '[^a-z0-9_]', '', 'g'
      )), '_'), ''),
      'user'
    );
    if pg_catalog.length(username_base) < 3 or username_base !~ '^[a-z0-9]' then
      username_base := 'user';
    end if;
    username_base := pg_catalog.left(username_base, 32);
    chosen_username := username_base;
    while exists (select 1 from public.profiles p where pg_catalog.lower(p.username) = chosen_username) loop
      chosen_username := pg_catalog.left(username_base, 31 - pg_catalog.length(suffix::text)) || '_' || suffix::text;
      suffix := suffix + 1;
    end loop;
  end if;

  insert into public.profiles (id, username, full_name, timezone, email_reminders)
  values (
    new.id,
    chosen_username,
    pg_catalog.left(coalesce(new.raw_user_meta_data ->> 'full_name', chosen_username), 80),
    chosen_timezone,
    coalesce(new.raw_user_meta_data ->> 'email_reminders', 'false') = 'true'
  );
  return new;
end;
$$;

grant update (username) on public.profiles to authenticated;
revoke all on function public.normalize_profile_username() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

commit;
