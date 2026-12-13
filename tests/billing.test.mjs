import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextDueDate, dateInTimezone, daysBetween, addDays, parseDate, monthlyAmount } from '../src/billing.js';

const subscription = (billing_date, cadence = 'monthly') => ({ billing_date, cadence });

test('monthly renewals clamp short months and preserve the original day', () => {
  const item = subscription('2026-01-31');
  assert.equal(nextDueDate(item, '2026-02-01'), '2026-02-28');
  assert.equal(nextDueDate(item, '2026-02-28'), '2026-02-28');
  assert.equal(nextDueDate(item, '2026-03-01'), '2026-03-31');
  assert.equal(nextDueDate(item, '2026-12-31'), '2026-12-31');
  assert.equal(nextDueDate(item, '2027-01-01'), '2027-01-31');
});

test('yearly leap-day renewals return to February 29 in leap years', () => {
  const item = subscription('2024-02-29', 'yearly');
  assert.equal(nextDueDate(item, '2025-01-01'), '2025-02-28');
  assert.equal(nextDueDate(item, '2025-03-01'), '2026-02-28');
  assert.equal(nextDueDate(item, '2028-01-01'), '2028-02-29');
});

test('weekly and one-time dates include today; one-time dates expire', () => {
  assert.equal(nextDueDate(subscription('2026-12-01', 'weekly'), '2026-12-08'), '2026-12-08');
  assert.equal(nextDueDate(subscription('2026-12-01', 'weekly'), '2026-12-09'), '2026-12-15');
  assert.equal(nextDueDate(subscription('2026-12-08', 'once'), '2026-12-08'), '2026-12-08');
  assert.equal(nextDueDate(subscription('2026-12-08', 'once'), '2026-12-09'), null);
  assert.equal(nextDueDate(subscription('2027-01-10'), '2026-12-08'), '2027-01-10');
});

test('dates use account timezone, including midnight and daylight saving boundaries', () => {
  const now = new Date('2026-12-08T17:30:00Z');
  assert.equal(dateInTimezone(now, 'Asia/Manila'), '2026-12-09');
  assert.equal(dateInTimezone(now, 'America/Los_Angeles'), '2026-12-08');
  assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.throws(() => parseDate('2026-02-30'), /valid date/);
  assert.throws(() => parseDate('not-a-date'), /valid date/);
});

test('monthly estimates exclude one-time costs', () => {
  assert.equal(monthlyAmount({ amount: 1200, cadence: 'yearly' }), 100);
  assert.equal(monthlyAmount({ amount: 12, cadence: 'weekly' }), 52);
  assert.equal(monthlyAmount({ amount: 150, cadence: 'once' }), 0);
});
