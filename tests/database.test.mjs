import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { nextDueDate } from '../src/billing.js';

test('database migration, account isolation, and reminder queue', async (t) => {
  // PGlite runs the actual PostgreSQL schema, triggers, policies, and functions.
  // Only Supabase's pre-existing auth objects are replaced with test fixtures.
  const db = new PGlite();
  const alice = '10000000-0000-4000-8000-000000000001';
  const bob = '10000000-0000-4000-8000-000000000002';
  const unverified = '10000000-0000-4000-8000-000000000003';
  const existing = '10000000-0000-4000-8000-000000000004';
  const aliceSub = '20000000-0000-4000-8000-000000000001';
  const bobSub = '20000000-0000-4000-8000-000000000002';
  const query = async (sql, params = []) => (await db.query(sql, params)).rows;
  async function asUser(id, action, role = 'authenticated') {
    await db.exec(`set role ${role}`);
    try {
      await query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
      return await action();
    } finally { await db.exec('reset role'); }
  }
  try {
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create schema auth;
      create table auth.users (
        id uuid primary key,
        email text,
        email_confirmed_at timestamptz,
        raw_user_meta_data jsonb not null default '{}'::jsonb
      );
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      grant usage on schema auth, public to anon, authenticated, service_role;
    `);
    await query('insert into auth.users(id, email) values ($1, $2)', [existing, 'existing@example.com']);
    await db.exec(await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
    await query(`insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values
      ($1, 'alice@example.com', now(), '{"full_name":"Alice","timezone":"Asia/Manila","email_reminders":true}'),
      ($2, 'bob@example.com', now(), '{"full_name":"Bob","timezone":"Asia/Manila","email_reminders":false}'),
      ($3, 'unverified@example.com', null, '{"email_reminders":true}')`, [alice, bob, unverified]);
    await query(`insert into public.subscriptions(id, user_id, name, amount, billing_date) values
      ($1, $2, 'Alice music', 149, '2026-11-09'),
      ($3, $4, 'Bob music', 200, '2026-11-09')`, [aliceSub, alice, bobSub, bob]);
    await query(`insert into public.subscriptions(user_id, name, amount, billing_date, status, reminder_enabled) values
      ($1, 'Paused', 100, '2026-11-09', 'paused', true),
      ($1, 'Reminder off', 100, '2026-11-09', 'active', false),
      ($2, 'Unverified', 100, '2026-11-09', 'active', true)`, [alice, unverified]);

    await t.test('signups create profiles with email consent and existing users are backfilled', async () => {
      const profiles = await query('select * from public.profiles order by id');
      assert.equal(profiles.length, 4);
      assert.equal(profiles.find((p) => p.id === alice).email_reminders, true);
      assert.equal(profiles.find((p) => p.id === bob).email_reminders, false);
      assert.equal(profiles.find((p) => p.id === existing).email_reminders, false);
    });

    await t.test('one account cannot read, edit, delete, or take ownership of another account’s data', async () => {
      await asUser(alice, async () => {
        assert.deepEqual((await query('select id from public.profiles')).map((p) => p.id), [alice]);
        assert.equal((await query('select * from public.subscriptions where user_id = $1', [bob])).length, 0);
        assert.equal((await query("update public.subscriptions set name = 'stolen' where id = $1 returning id", [bobSub])).length, 0);
        assert.equal((await query('delete from public.subscriptions where id = $1 returning id', [bobSub])).length, 0);
        await assert.rejects(query('update public.subscriptions set user_id = $1 where id = $2', [bob, aliceSub]), /row-level security/);
        await assert.rejects(query("insert into public.subscriptions(user_id,name,amount,billing_date) values ($1,'Invalid',1,'2026-12-09')", [bob]), /row-level security/);
        assert.equal((await query('select * from public.subscriptions')).length, 3);
      });
      await asUser(bob, async () => assert.equal((await query('select * from public.subscriptions')).length, 1));
    });

    await t.test('own-account CRUD persists in PostgreSQL and profile IDs cannot be changed', async () => {
      await asUser(bob, async () => {
        const [added] = await query("insert into public.subscriptions(name, amount, billing_date) values ('Cloud storage',49,'2026-12-10') returning *");
        assert.equal(added.user_id, bob);
        await query('update public.subscriptions set amount = 99 where id = $1', [added.id]);
        assert.equal(Number((await query('select amount from public.subscriptions where id = $1', [added.id]))[0].amount), 99);
        await query('delete from public.subscriptions where id = $1', [added.id]);
        assert.equal((await query('select id from public.subscriptions where id = $1', [added.id])).length, 0);
        await query("update public.profiles set theme = 'dark' where id = $1", [bob]);
        assert.equal((await query('select theme from public.profiles where id = $1', [bob]))[0].theme, 'dark');
        await assert.rejects(query("update public.profiles set theme = 'sepia' where id = $1", [bob]), /theme/);
        await assert.rejects(query('update public.profiles set id = $1 where id = $2', [alice, bob]), /permission denied/);
        await assert.rejects(query("update public.profiles set timezone = 'not-a-timezone' where id = $1", [bob]), /valid timezone/);
      });
    });

    await t.test('anonymous users and normal accounts cannot access the mail queue or invoke its job', async () => {
      await asUser('', async () => {
        await assert.rejects(query('select * from public.subscriptions'), /permission denied/);
        await assert.rejects(query('select * from public.profiles'), /permission denied/);
      }, 'anon');
      await asUser(alice, async () => {
        await assert.rejects(query('select * from public.reminder_deliveries'), /permission denied/);
        await assert.rejects(query('select * from public.claim_due_reminders()'), /permission denied/);
      });
    });

    await t.test('database and frontend agree on calendar recurrence, including leap years', async () => {
      for (const [anchor, cadence] of [['2024-01-31', 'monthly'], ['2024-02-29', 'yearly'], ['2026-11-27', 'weekly'], ['2026-12-08', 'once']]) {
        const rows = await query(`select target::date::text as target,
          public.subscription_is_due($1::date, $2, target::date) as due
          from generate_series('2026-01-01'::timestamp,'2028-03-31'::timestamp, interval '1 day') target`, [anchor, cadence]);
        for (const row of rows) assert.equal(row.due, nextDueDate({ billing_date: anchor, cadence }, row.target) === row.target, `${cadence} ${anchor} at ${row.target}`);
      }
    });

    await t.test('only verified, opted-in, active subscriptions are claimed after 9 AM the day before', async () => {
      assert.equal((await query("select * from public.claim_due_reminders(15, '2026-12-08T00:45:00Z')")).length, 0);
      const jobs = await asUser('', () => query("select * from public.claim_due_reminders(15, '2026-12-08T01:00:00Z')"), 'service_role');
      assert.equal(jobs.length, 1);
      assert.equal(jobs[0].subscription_id, aliceSub);
      assert.equal(jobs[0].recipient, 'alice@example.com');
      assert.equal(jobs[0].due_date.toISOString?.().slice(0, 10) || jobs[0].due_date, '2026-12-09');
      assert.equal((await query("select * from public.claim_due_reminders(15, '2026-12-08T01:01:00Z')")).length, 0);
      const retry = await query("select * from public.claim_due_reminders(15, '2026-12-08T01:06:00Z')");
      assert.equal(retry[0].delivery_id, jobs[0].delivery_id);
      await query("update public.reminder_deliveries set status = 'sent' where id = $1", [retry[0].delivery_id]);
      assert.equal((await query("select * from public.claim_due_reminders(15, '2026-12-08T02:00:00Z')")).length, 0);
    });

    await t.test('turning off reminders cancels a pending retry', async () => {
      await query("update public.reminder_deliveries set status = 'pending', claimed_until = null");
      await asUser(alice, () => query('update public.profiles set email_reminders = false where id = $1', [alice]));
      assert.equal((await query("select * from public.claim_due_reminders(15, '2026-12-08T02:15:00Z')")).length, 0);
    });

    await t.test('an expired SMTP send is held for review instead of being sent twice', async () => {
      await query('update public.profiles set email_reminders = true where id = $1', [alice]);
      await query("update public.reminder_deliveries set status = 'sending', claimed_until = '2026-12-08T02:00:00Z'");
      assert.equal((await query("select * from public.claim_due_reminders(15, '2026-12-08T02:15:00Z')")).length, 0);
      assert.equal((await query('select status from public.reminder_deliveries'))[0].status, 'uncertain');
    });

    await t.test('existing installations upgrade without losing records or resending old attempts', async () => {
      const before = (await query("select pg_get_functiondef('public.claim_due_reminders(integer,timestamptz)'::regprocedure) as definition"))[0].definition;
      await db.exec(`update public.reminder_deliveries set status = 'pending';
        alter table public.reminder_deliveries drop constraint reminder_deliveries_status_check;
        alter table public.reminder_deliveries add constraint reminder_deliveries_status_check
          check (status in ('pending', 'processing', 'sent'));`);
      await db.exec(await readFile(new URL('../supabase/migrations/002_gmail_delivery.sql', import.meta.url), 'utf8'));
      assert.equal((await query('select count(*)::int as count from public.reminder_deliveries'))[0].count, 1);
      assert.equal((await query('select status from public.reminder_deliveries'))[0].status, 'uncertain');
      const after = (await query("select pg_get_functiondef('public.claim_due_reminders(integer,timestamptz)'::regprocedure) as definition"))[0].definition;
      assert.equal(after, before, 'Fresh and upgraded databases must have the same queue function');
      assert.equal((await query("select * from public.claim_due_reminders(15, '2026-12-08T03:00:00Z')")).length, 0);
      await asUser(alice, () => assert.rejects(query('select * from public.claim_due_reminders()'), /permission denied/));
    });
  } finally { await db.close(); }
});
