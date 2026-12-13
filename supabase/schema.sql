-- Run this whole file once in the Supabase SQL Editor.
-- The auth.users table, auth.uid(), and Supabase roles already exist there.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (username ~ '^[a-z0-9][a-z0-9_]{2,31}$'),
  full_name text not null default '' check (char_length(full_name) <= 80),
  timezone text not null default 'Asia/Manila',
  email_reminders boolean not null default false,
  theme text not null default 'light' check (theme in ('light', 'dark')),
  created_at timestamptz not null default now()
);
create unique index profiles_username_lower_unique on public.profiles (lower(username));

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  amount numeric(12,2) not null check (amount >= 0 and amount <= 9999999999.99),
  currency text not null default 'PHP' check (currency in ('PHP', 'USD', 'SGD', 'EUR', 'GBP')),
  cadence text not null default 'monthly' check (cadence in ('weekly', 'monthly', 'yearly', 'once')),
  billing_date date not null check (billing_date between date '2000-01-01' and date '2100-12-31'),
  category text not null default 'Other' check (category in ('Entertainment', 'Productivity', 'Lifestyle', 'Utilities', 'Other')),
  status text not null default 'active' check (status in ('active', 'paused')),
  reminder_enabled boolean not null default true,
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now()
);
create index subscriptions_user_id_idx on public.subscriptions(user_id);

create function public.validate_profile_timezone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Choose a valid timezone.';
  end if;
  return new;
end;
$$;
create trigger validate_profile_timezone before insert or update on public.profiles
for each row execute function public.validate_profile_timezone();

create function public.normalize_profile_username()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.username := pg_catalog.lower(pg_catalog.btrim(new.username));
  if new.username !~ '^[a-z0-9][a-z0-9_]{2,31}$' then
    raise exception 'Use 3-32 letters, numbers, or underscores for the username.';
  end if;
  return new;
end;
$$;
create trigger normalize_profile_username before insert or update of username on public.profiles
for each row execute function public.normalize_profile_username();

create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  chosen_timezone text := new.raw_user_meta_data ->> 'timezone';
  requested_username text := pg_catalog.lower(pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  username_base text;
  chosen_username text;
  suffix integer := 1;
begin
  if chosen_timezone is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = chosen_timezone) then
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
    left(coalesce(new.raw_user_meta_data ->> 'full_name', chosen_username), 80),
    chosen_timezone,
    coalesce(new.raw_user_meta_data ->> 'email_reminders', 'false') = 'true'
  );
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Also create profiles for any accounts you created before running this script.
do $$
declare
  user_row record;
  username_base text;
  chosen_username text;
  chosen_timezone text;
  suffix integer;
begin
  for user_row in
    select u.id, u.email, u.raw_user_meta_data
    from auth.users u
    left join public.profiles p on p.id = u.id
    where p.id is null
    order by u.id
  loop
    username_base := coalesce(
      nullif(pg_catalog.btrim(pg_catalog.lower(pg_catalog.regexp_replace(
        coalesce(user_row.raw_user_meta_data ->> 'username', pg_catalog.split_part(coalesce(user_row.email, ''), '@', 1)),
        '[^a-z0-9_]', '', 'g'
      )), '_'), ''),
      'user'
    );
    if pg_catalog.length(username_base) < 3 or username_base !~ '^[a-z0-9]' then
      username_base := 'user';
    end if;
    username_base := pg_catalog.left(username_base, 32);
    chosen_username := username_base;
    suffix := 1;
    while exists (select 1 from public.profiles p where pg_catalog.lower(p.username) = chosen_username) loop
      chosen_username := pg_catalog.left(username_base, 31 - pg_catalog.length(suffix::text)) || '_' || suffix::text;
      suffix := suffix + 1;
    end loop;
    chosen_timezone := user_row.raw_user_meta_data ->> 'timezone';
    if chosen_timezone is null or not exists (
      select 1 from pg_catalog.pg_timezone_names where name = chosen_timezone
    ) then
      chosen_timezone := 'Asia/Manila';
    end if;
    insert into public.profiles (id, username, full_name, timezone, email_reminders)
    values (
      user_row.id,
      chosen_username,
      pg_catalog.left(coalesce(user_row.raw_user_meta_data ->> 'full_name', chosen_username), 80),
      chosen_timezone,
      coalesce(user_row.raw_user_meta_data ->> 'email_reminders', 'false') = 'true'
    );
  end loop;
end;
$$;

alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
revoke all on public.profiles, public.subscriptions from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (username, full_name, timezone, email_reminders, theme) on public.profiles to authenticated;
grant select, insert, update, delete on public.subscriptions to authenticated;
grant all on public.profiles, public.subscriptions to service_role;

-- Keep an auth account intact while clearing its subscription data and preferences.
create function public.admin_reset_user_app_data(target_user_id uuid)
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

create policy "Read own profile" on public.profiles for select to authenticated
using ((select auth.uid()) = id);
create policy "Update own profile" on public.profiles for update to authenticated
using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "Read own subscriptions" on public.subscriptions for select to authenticated
using ((select auth.uid()) = user_id);
create policy "Insert own subscriptions" on public.subscriptions for insert to authenticated
with check ((select auth.uid()) = user_id);
create policy "Update own subscriptions" on public.subscriptions for update to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Delete own subscriptions" on public.subscriptions for delete to authenticated
using ((select auth.uid()) = user_id);

-- Monthly and yearly renewals keep their original day, clamped for short months.
-- Example: January 31 -> February 28 -> March 31.
create function public.subscription_is_due(anchor date, cadence text, target date)
returns boolean language sql immutable strict set search_path = '' as $$
  select target >= anchor and case cadence
    when 'once' then target = anchor
    when 'weekly' then (target - anchor) % 7 = 0
    when 'monthly' then extract(day from target) = least(
      extract(day from anchor),
      extract(day from (date_trunc('month', target::timestamp) + interval '1 month - 1 day'))
    )
    when 'yearly' then extract(month from target) = extract(month from anchor)
      and extract(day from target) = least(
        extract(day from anchor),
        extract(day from (date_trunc('month', target::timestamp) + interval '1 month - 1 day'))
      )
    else false
  end;
$$;

-- This table is server only. Keep the payload stable while a delivery is pending.
create table public.reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  due_date date not null,
  recipient text not null,
  subscription_name text not null,
  amount numeric(12,2) not null,
  currency text not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sending', 'sent', 'uncertain')),
  claimed_until timestamptz,
  provider_id text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (subscription_id, due_date)
);
alter table public.reminder_deliveries enable row level security;
revoke all on public.reminder_deliveries from anon, authenticated;
grant all on public.reminder_deliveries to service_role;
create index reminder_deliveries_queue_idx on public.reminder_deliveries(status, claimed_until);

-- A lease prevents overlapping scheduled runs from sending the same reminder.
-- Only service_role may call this function; run_at allows deterministic tests.
create function public.claim_due_reminders(batch_size integer default 15, run_at timestamptz default now())
returns table (
  delivery_id uuid, subscription_id uuid, user_id uuid, due_date date,
  recipient text, subscription_name text, amount numeric, currency text
)
language plpgsql security definer set search_path = '' as $$
begin
  -- SMTP may have accepted mail before a worker stopped. Never resend blindly.
  update public.reminder_deliveries d
  set status = 'uncertain', claimed_until = null
  where d.status = 'sending' and d.claimed_until < run_at;

  insert into public.reminder_deliveries
    (subscription_id, user_id, due_date, recipient, subscription_name, amount, currency)
  select s.id, s.user_id, (run_at at time zone p.timezone)::date + 1,
    u.email, s.name, s.amount, s.currency
  from public.subscriptions s
  join public.profiles p on p.id = s.user_id
  join auth.users u on u.id = s.user_id
  where s.status = 'active' and s.reminder_enabled and p.email_reminders
    and u.email_confirmed_at is not null and u.email is not null
    and extract(hour from run_at at time zone p.timezone) >= 9
    and public.subscription_is_due(s.billing_date, s.cadence, (run_at at time zone p.timezone)::date + 1)
  on conflict on constraint reminder_deliveries_subscription_id_due_date_key do nothing;

  return query
  with candidates as (
    select d.id
    from public.reminder_deliveries d
    join public.subscriptions s on s.id = d.subscription_id
    join public.profiles p on p.id = d.user_id
    join auth.users u on u.id = d.user_id
    where (d.status = 'pending' or (d.status = 'processing' and d.claimed_until < run_at))
      and s.status = 'active' and s.reminder_enabled and p.email_reminders
      and u.email_confirmed_at is not null and u.email = d.recipient
      and d.due_date = (run_at at time zone p.timezone)::date + 1
      and extract(hour from run_at at time zone p.timezone) >= 9
      and public.subscription_is_due(s.billing_date, s.cadence, d.due_date)
    order by d.created_at, d.id
    limit least(greatest(batch_size, 1), 15)
    for update of d skip locked
  ), claimed as (
    update public.reminder_deliveries d
    set status = 'processing', claimed_until = run_at + interval '5 minutes'
    from candidates c where d.id = c.id
    returning d.*
  )
  select c.id, c.subscription_id, c.user_id, c.due_date,
    c.recipient, c.subscription_name, c.amount, c.currency
  from claimed c;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.validate_profile_timezone() from public, anon, authenticated;
revoke all on function public.normalize_profile_username() from public, anon, authenticated;
revoke all on function public.subscription_is_due(date, text, date) from public, anon, authenticated;
revoke all on function public.claim_due_reminders(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(integer, timestamptz) to service_role;

commit;
