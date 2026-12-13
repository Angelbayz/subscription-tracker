import { createClient } from '@supabase/supabase-js';
import { runReminders } from '../lib/reminders.mjs';
import { createGmailMailer } from '../lib/gmail.mjs';

// Netlify only invokes this on its schedule, not through a public HTTP route.
export default async function handler() {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, SITE_URL } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) throw new Error('Missing server-side Supabase configuration.');
  const { mailer, from } = createGmailMailer();
  const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, options) => fetch(input, { ...options, signal: AbortSignal.timeout(4000) }) },
  });
  try {
    const result = await runReminders({ db, mailer, from, siteUrl: SITE_URL });
    console.log('Reminder run complete', result);
  } finally { mailer.close(); }
}
