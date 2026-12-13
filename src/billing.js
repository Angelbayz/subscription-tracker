// Calendar dates stay in YYYY-MM-DD form. Never parse them in the device timezone.
export function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) throw new Error('Choose a valid date.');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) throw new Error('Choose a valid date.');
  return date;
}

export function dateInTimezone(now = new Date(), timezone = 'Asia/Manila') {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(value, amount) {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
  return Math.round((parseDate(to) - parseDate(from)) / 86400000);
}

function clampedDate(year, month, day) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function nextDueDate(subscription, today) {
  const { billing_date: anchor, cadence } = subscription;
  const start = parseDate(anchor);
  const current = parseDate(today);
  if (anchor >= today) return anchor;
  if (cadence === 'once') return null;
  if (cadence === 'weekly') return addDays(anchor, Math.ceil(daysBetween(anchor, today) / 7) * 7);
  if (cadence === 'monthly') {
    let year = current.getUTCFullYear();
    let month = current.getUTCMonth();
    let candidate = clampedDate(year, month, start.getUTCDate());
    if (candidate < today) {
      month += 1;
      if (month === 12) { year += 1; month = 0; }
      candidate = clampedDate(year, month, start.getUTCDate());
    }
    return candidate;
  }
  if (cadence === 'yearly') {
    let year = current.getUTCFullYear();
    let candidate = clampedDate(year, start.getUTCMonth(), start.getUTCDate());
    if (candidate < today) candidate = clampedDate(++year, start.getUTCMonth(), start.getUTCDate());
    return candidate;
  }
  throw new Error('Unknown billing cycle.');
}

export function monthlyAmount(subscription) {
  const amount = Number(subscription.amount);
  return { monthly: amount, yearly: amount / 12, weekly: amount * 52 / 12, once: 0 }[subscription.cadence] ?? 0;
}

export function money(amount, currency = 'PHP') {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
}

export function displayDate(value, options = {}) {
  return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC', ...options }).format(parseDate(value));
}

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}
