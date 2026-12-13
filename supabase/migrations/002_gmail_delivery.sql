-- For a database initialized with the earlier Resend version only.
-- Pause the previous scheduled function before running this migration once.
-- New projects should run ../schema.sql instead.
begin;

alter table public.reminder_deliveries drop constraint reminder_deliveries_status_check;
alter table public.reminder_deliveries add constraint reminder_deliveries_status_check
  check (status in ('pending', 'processing', 'sending', 'sent', 'uncertain'));

-- Previous provider attempts might already have been accepted. Review these
-- records instead of delivering the same old message through a new provider.
update public.reminder_deliveries
set status = 'uncertain', claimed_until = null
where status in ('pending', 'processing');

create or replace function public.claim_due_reminders(batch_size integer default 15, run_at timestamptz default now())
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

revoke all on function public.claim_due_reminders(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(integer, timestamptz) to service_role;
commit;
