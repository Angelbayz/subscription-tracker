import { displayDate, escapeHtml, money } from '../../src/billing.js';

export function reminderMessage(job, { from, siteUrl }) {
  const amount = money(job.amount, job.currency);
  const date = displayDate(job.due_date, { year: 'numeric' });
  const link = new URL(siteUrl);
  if (!['http:', 'https:'].includes(link.protocol)) throw new Error('SITE_URL must be an HTTP or HTTPS URL.');
  link.hash = '';
  link.search = '';
  const name = job.subscription_name;
  const text = `A little heads-up: ${name} renews tomorrow, ${date}, for ${amount}.\n\nView your subscriptions or turn off reminders in Settings: ${link.href}\n\nSubtrack`;
  const safeName = escapeHtml(name);
  const safeDate = escapeHtml(date);
  const safeAmount = escapeHtml(amount);
  const safeLink = escapeHtml(link.href);
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>A little heads-up</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f2f0e9;font-family:Arial,Helvetica,sans-serif;color:#20201d;-webkit-text-size-adjust:100%;">
    <div style="display:none;font-size:1px;color:#f2f0e9;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">
      ${safeName} renews tomorrow, ${safeDate}, for ${safeAmount}.
    </div>
    <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f2f0e9" style="width:100%;border-collapse:collapse;background-color:#f2f0e9;">
      <tr>
        <td align="center" style="padding:36px 14px;">
          <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="width:100%;max-width:800px;border-collapse:separate;border-spacing:0;background-color:#ffffff;border-radius:28px;overflow:hidden;box-shadow:0 12px 36px rgba(55,43,12,.12);">
            <tr>
              <td bgcolor="#f3c42f" style="padding:34px 42px 42px;background-color:#f3c42f;border-radius:28px 28px 0 0;">
                <table role="presentation" border="0" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
                  <tr>
                    <td width="64" height="64" align="center" valign="middle" bgcolor="#382707" style="width:64px;height:64px;background-color:#382707;border-radius:18px;color:#f3c42f;font-size:29px;font-weight:700;line-height:64px;">&#9749;</td>
                    <td valign="middle" style="padding-left:16px;color:#382707;font-size:29px;font-weight:700;letter-spacing:-1px;">subtrack<span style="color:#9a7100;">.</span></td>
                  </tr>
                </table>
                <h1 style="margin:62px 0 0;color:#382707;font-size:50px;font-weight:700;line-height:1.08;letter-spacing:-2px;">A little heads-up.</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:34px 42px 40px;">
                <p style="margin:0 0 28px;color:#22211e;font-size:25px;line-height:1.45;">
                  <strong>${safeName}</strong> renews tomorrow, <strong>${safeDate}</strong>, for <strong>${safeAmount}</strong>.
                </p>
                <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#fbf6e5" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#fbf6e5;border-radius:22px;">
                  <tr>
                    <td style="padding:23px 26px 20px;color:#68655e;font-size:17px;border-bottom:1px solid #e7ddb9;">Subscription</td>
                    <td align="right" style="padding:23px 26px 20px;color:#24221d;font-size:18px;font-weight:700;border-bottom:1px solid #e7ddb9;">${safeName}</td>
                  </tr>
                  <tr>
                    <td style="padding:20px 26px;color:#68655e;font-size:17px;border-bottom:1px solid #e7ddb9;">Renews</td>
                    <td align="right" style="padding:20px 26px;color:#24221d;font-size:18px;font-weight:700;border-bottom:1px solid #e7ddb9;">Tomorrow, ${safeDate}</td>
                  </tr>
                  <tr>
                    <td style="padding:20px 26px 23px;color:#68655e;font-size:17px;">Amount</td>
                    <td align="right" style="padding:20px 26px 23px;color:#24221d;font-size:23px;font-weight:700;">${safeAmount}</td>
                  </tr>
                </table>
                <table role="presentation" border="0" cellspacing="0" cellpadding="0" style="margin-top:30px;border-collapse:separate;border-spacing:0;">
                  <tr>
                    <td align="center" bgcolor="#f3c42f" style="background-color:#f3c42f;border-radius:999px;">
                      <a href="${safeLink}" target="_blank" style="display:inline-block;padding:18px 36px;border:1px solid #f3c42f;border-radius:999px;color:#382707;font-size:18px;font-weight:700;text-decoration:none;">View your subscriptions</a>
                    </td>
                  </tr>
                </table>
                <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="width:100%;margin-top:30px;border-collapse:collapse;">
                  <tr><td style="height:1px;border-top:1px solid #e5e1d6;font-size:1px;line-height:1px;">&nbsp;</td></tr>
                </table>
                <p style="margin:22px 0 0;color:#6f6d68;font-size:15px;line-height:1.7;">
                  You asked for reminders one day before renewal. You can turn these off in Settings in Subtrack.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  return {
    from,
    to: [job.recipient],
    subject: `Tomorrow: ${name.replace(/[\r\n]/g, ' ')} renews`,
    text,
    html,
  };
}

async function updateDelivery(db, job, values, expectedStatus) {
  const { data, error } = await db.from('reminder_deliveries').update(values)
    .eq('id', job.delivery_id).eq('status', expectedStatus).select('id').maybeSingle();
  if (error) throw new Error('Could not update the reminder delivery.');
  return Boolean(data);
}

function safeToRetry(error) {
  // An explicit SMTP rejection, or failure before DATA, means no mail was accepted.
  // Connection loss during/after DATA is ambiguous and must not be retried blindly.
  return error.code === 'EAUTH' || error.code === 'ENORECIPIENTS'
    || (error.responseCode >= 400 && error.responseCode <= 599)
    || ['CONN', 'EHLO', 'HELO', 'STARTTLS', 'AUTH', 'AUTH PLAIN', 'AUTH LOGIN', 'MAIL FROM', 'RCPT TO'].includes(error.command);
}

async function sendWithTimeout(mailer, message, timeoutMs) {
  let timer;
  try {
    return await Promise.race([
      mailer.sendMail(message),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => {
          try { mailer.close?.(); } catch { /* The send is still uncertain. */ }
          reject(new Error('SMTP delivery outcome is unknown after a timeout.'));
        }, timeoutMs);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

export async function runReminders({ db, mailer, from, siteUrl, log = console, pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), clock = Date.now, sendTimeoutMs = 8000 }) {
  if (!mailer?.sendMail || !from || !siteUrl) throw new Error('Missing reminder email configuration.');
  // Validate configuration before claiming any jobs.
  reminderMessage({ subscription_name: '', amount: 0, currency: 'PHP', due_date: '2026-01-01', recipient: '' }, { from, siteUrl });
  const startedAt = clock();
  const { data: jobs, error } = await db.rpc('claim_due_reminders', { batch_size: 15 });
  if (error) {
    // Log only the Postgres/PostgREST error code; never include request data.
    const code = typeof error.code === 'string' && /^[A-Z0-9]{3,12}$/.test(error.code)
      ? error.code
      : 'UNKNOWN';
    const message = String(error.message || '').toLowerCase();
    const reason = /fetch|network|timeout|aborted|connection|econn|enotfound/.test(message)
      ? 'network'
      : /jwt|auth|permission|forbidden|unauthorized/.test(message)
        ? 'authorization'
        : /schema cache|claim_due_reminders|function.*(not found|does not exist)/.test(message)
          ? 'rpc_or_schema'
          : /relation|column|table.*(not found|does not exist)/.test(message)
            ? 'database_schema'
            : /constraint|violates/.test(message)
              ? 'database_constraint'
              : 'database_request_failed';
    const status = Number.isInteger(error.status) ? error.status : 'UNKNOWN';
    const name = typeof error.name === 'string' && /^[A-Za-z0-9_]{1,32}$/.test(error.name)
      ? error.name
      : 'UNKNOWN';
    const summary = message
      .replace(/https?:\/\/[^\s'"<>]+/gi, '[url]')
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
      .replace(/\b(?:eyJ[A-Za-z0-9._-]{8,}|sb_secret_[A-Za-z0-9_-]{8,})\b/gi, '[token]')
      .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, '[id]')
      .replace(/(['"])[^'"\r\n]{1,120}\1/g, '[value]')
      .slice(0, 160) || 'no-message';
    log.error('Could not claim reminder jobs', { code, reason, status, name, summary });
    throw new Error(`Could not claim reminder jobs (code ${code}, reason ${reason}, status ${status}, type ${name}).`);
  }
  const result = { claimed: jobs.length, sent: 0, failed: 0, uncertain: 0, deferred: 0 };

  // Send sequentially. At most 15 jobs are leased per run; later scheduled runs
  // pick up remaining queued jobs.
  for (const [index, job] of jobs.entries()) {
    // Stay inside Netlify's 30-second scheduled-function limit. Unprocessed leases
    // expire before the next run, so they are retried without being lost.
    if (clock() - startedAt > 8000) { result.deferred += jobs.length - index; break; }
    if (index) await pause(600);
    let reserved = false;
    let accepted = false;
    try {
      reserved = await updateDelivery(db, job, { status: 'sending' }, 'processing');
      if (!reserved) { result.deferred += 1; continue; }
      const info = await sendWithTimeout(mailer, {
        ...reminderMessage(job, { from, siteUrl }),
        // A stable Message-ID helps trace mail. Gmail does not promise deduplication.
        messageId: `<subtrack-${job.delivery_id}@gmail.com>`,
      }, sendTimeoutMs);
      if (!info?.accepted?.length) {
        throw Object.assign(new Error('SMTP did not accept a recipient.'), { code: 'ENORECIPIENTS' });
      }
      accepted = true;
      const recorded = await updateDelivery(db, job, {
        status: 'sent', sent_at: new Date().toISOString(), provider_id: info.messageId || null, claimed_until: null,
      }, 'sending');
      if (!recorded) throw new Error('Could not record the reminder delivery.');
      result.sent += 1;
    } catch (error) {
      const retry = reserved && !accepted && safeToRetry(error);
      if (reserved && !retry) result.uncertain += 1;
      else result.failed += 1;
      log.error(reserved && !retry ? 'Reminder outcome uncertain; automatic retry stopped' : 'Reminder failed before SMTP acceptance', {
        deliveryId: job.delivery_id,
      });
      if (reserved) {
        try {
          await updateDelivery(db, job, { status: retry ? 'pending' : 'uncertain', claimed_until: null }, 'sending');
        } catch {
          // A stale 'sending' record becomes 'uncertain' on the next queue run.
          log.error('Reminder record needs review', { deliveryId: job.delivery_id });
        }
      }
      // Avoid repeated authentication/quota errors or another send after a timeout.
      result.deferred += jobs.length - index - 1;
      break;
    }
  }
  return result;
}
