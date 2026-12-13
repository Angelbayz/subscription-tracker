import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderMessage, runReminders } from '../netlify/lib/reminders.mjs';
import { gmailConfiguration, createGmailMailer } from '../netlify/lib/gmail.mjs';
import nodemailer from 'nodemailer';

const job = { delivery_id: 'delivery-1', subscription_name: 'Netflix <script>', recipient: 'person@example.com', due_date: '2026-12-09', amount: '399.00', currency: 'PHP' };
const options = { from: { name: 'Subtrack', address: 'sender@gmail.com' }, siteUrl: 'https://example.com', pause: async () => {}, log: { error() {} } };
const successMailer = { sendMail: async () => ({ accepted: [job.recipient], messageId: 'email-1' }) };

function fakeDb(jobs, failStatus) {
  const updates = [];
  const states = new Map(jobs.map((item) => [item.delivery_id, 'processing']));
  return {
    updates, states,
    rpc: async (name, args) => {
      assert.equal(name, 'claim_due_reminders');
      assert.equal(args.batch_size, 15);
      return { data: jobs.filter((item) => states.get(item.delivery_id) === 'processing'), error: null };
    },
    from: (name) => {
      assert.equal(name, 'reminder_deliveries');
      return { update: (record) => {
        const filters = {};
        return {
          eq(key, value) { filters[key] = value; return this; }, select() { return this; },
          async maybeSingle() {
            updates.push({ record, ...filters });
            if (record.status === failStatus) return { data: null, error: { message: 'database unavailable' } };
            if (states.get(filters.id) !== filters.status) return { data: null, error: null };
            states.set(filters.id, record.status);
            return { data: { id: filters.id }, error: null };
          },
        };
      } };
    },
  };
}

test('Gmail uses TLS, the configured sender and an App Password with display spaces removed', () => {
  const config = gmailConfiguration({ GMAIL_USER: 'sender@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' });
  assert.equal(config.transport.host, 'smtp.gmail.com');
  assert.equal(config.transport.port, 465);
  assert.equal(config.transport.secure, true);
  assert.equal(config.transport.auth.pass, 'abcdefghijklmnop');
  assert.equal(config.from.address, config.transport.auth.user);
  assert.equal(config.transport.logger, false);
  assert.throws(() => gmailConfiguration({ GMAIL_USER: 'bad\r\naddress', GMAIL_APP_PASSWORD: 'abcdefghijklmnop' }), /GMAIL_USER/);
  assert.throws(() => gmailConfiguration({ GMAIL_USER: 'sender@gmail.com', GMAIL_APP_PASSWORD: 'short' }), /App Password/);
  const { mailer } = createGmailMailer({ GMAIL_USER: 'sender@gmail.com', GMAIL_APP_PASSWORD: 'abcdefghijklmnop' });
  assert.equal(typeof mailer.sendMail, 'function');
  mailer.close();
});

test('email contains the due date, amount, settings link and escaped user content', () => {
  const message = reminderMessage(job, options);
  assert.match(message.text, /399\.00/);
  assert.match(message.text, /Dec 9, 2026/);
  assert.match(message.html, /Netflix &lt;script&gt;/);
  assert.doesNotMatch(message.html, /Netflix <script>/);
  assert.match(message.text, /turn off reminders in Settings/);
  assert.throws(() => reminderMessage(job, { ...options, siteUrl: 'javascript:alert(1)' }), /HTTP/);
});

test('Nodemailer renders the configured sender, recipient, and Message-ID without making a network request', async () => {
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const messageId = '<subtrack-delivery-1@gmail.com>';
  try {
    const info = await transport.sendMail({ ...reminderMessage(job, options), messageId });
    const rendered = info.message.toString();
    assert.match(rendered, /From: Subtrack <sender@gmail\.com>/);
    assert.match(rendered, /To: person@example\.com/);
    assert.match(rendered, /Message-ID: <subtrack-delivery-1@gmail\.com>/);
    assert.match(rendered, /multipart\/alternative/);
    assert.match(rendered, /Content-Type: text\/html/);
    assert.deepEqual(info.envelope.to, [job.recipient]);
  } finally { transport.close(); }
});

test('successful SMTP acceptance is recorded once and a repeated run does not send again', async () => {
  const db = fakeDb([job]);
  let sends = 0;
  const mailer = { sendMail: async (message) => {
    sends++;
    assert.deepEqual(message.to, [job.recipient]);
    assert.equal(message.from.address, 'sender@gmail.com');
    assert.equal(message.messageId, '<subtrack-delivery-1@gmail.com>');
    return successMailer.sendMail();
  } };
  const result = await runReminders({ ...options, db, mailer });
  assert.deepEqual(result, { claimed: 1, sent: 1, failed: 0, uncertain: 0, deferred: 0 });
  assert.equal(db.states.get(job.delivery_id), 'sent');
  assert.equal(db.updates[1].record.provider_id, 'email-1');
  await runReminders({ ...options, db, mailer });
  assert.equal(sends, 1);
});

test('an explicit SMTP rejection or pre-DATA failure can retry without marking sent', async () => {
  for (const failure of [{ code: 'EAUTH' }, { responseCode: 550, command: 'DATA' }, { code: 'ETIMEDOUT', command: 'CONN' }]) {
    const db = fakeDb([job]);
    const result = await runReminders({ ...options, db, mailer: { sendMail: async () => { throw Object.assign(new Error('private provider details'), failure); } } });
    assert.equal(result.failed, 1);
    assert.equal(result.uncertain, 0);
    assert.equal(db.states.get(job.delivery_id), 'pending');
  }
});

test('a disconnect during DATA is held as uncertain and is not retried automatically', async () => {
  const db = fakeDb([job]);
  let sends = 0;
  const mailer = { sendMail: async () => { sends++; throw Object.assign(new Error('connection lost'), { code: 'ECONNECTION', command: 'DATA' }); } };
  const result = await runReminders({ ...options, db, mailer });
  assert.equal(result.uncertain, 1);
  assert.equal(db.states.get(job.delivery_id), 'uncertain');
  await runReminders({ ...options, db, mailer });
  assert.equal(sends, 1);
});

test('a database failure after SMTP acceptance cannot trigger another send', async () => {
  const db = fakeDb([job], 'sent');
  let sends = 0;
  const mailer = { sendMail: async () => { sends++; return successMailer.sendMail(); } };
  const result = await runReminders({ ...options, db, mailer });
  assert.equal(result.uncertain, 1);
  assert.equal(db.states.get(job.delivery_id), 'uncertain');
  await runReminders({ ...options, db, mailer });
  assert.equal(sends, 1);
});

test('an unrecorded send cannot start, and a mail timeout is held for review', async () => {
  const failedReservation = fakeDb([job], 'sending');
  let sends = 0;
  await runReminders({ ...options, db: failedReservation, mailer: { sendMail: async () => { sends++; } } });
  assert.equal(sends, 0);
  assert.equal(failedReservation.states.get(job.delivery_id), 'processing');
  const db = fakeDb([job]);
  let closed = false;
  const result = await runReminders({ ...options, db, sendTimeoutMs: 10, mailer: { sendMail: () => new Promise(() => {}), close() { closed = true; } } });
  assert.equal(closed, true);
  assert.equal(result.uncertain, 1);
  assert.equal(db.states.get(job.delivery_id), 'uncertain');
});

test('a run stops before the host timeout and leaves remaining leases for retry', async () => {
  const db = fakeDb([job, { ...job, delivery_id: 'delivery-2' }]);
  let ticks = 0;
  const result = await runReminders({ ...options, db, clock: () => ticks++ * 19000, mailer: successMailer });
  assert.equal(result.deferred, 2);
  assert.equal(db.updates.length, 0);
});

test('missing configuration and failed claims cannot send emails', async () => {
  await assert.rejects(runReminders({ ...options, db: fakeDb([]) }), /configuration/);
  await assert.rejects(runReminders({ ...options, mailer: successMailer, db: { rpc: async () => ({ error: {} }) } }), /claim/);
});
