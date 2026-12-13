# Subtrack — Subscription tracker

**Live app:** [Open Subtrack](https://subscriptiontracker0.netlify.app/)


A simple project for your Netlify website, with Supabase accounts and database, and reminders sent from one project Gmail account.

Use the **Supabase Free plan** for accounts and saved data, and the **Netlify Free plan** for hosting and scheduled functions, within their usage limits. **Supabase Storage is not used. No sender domain purchase or Resend account is needed.** Gmail sending is suitable for a small project, subject to Google's account and sending limits. [Supabase pricing](https://supabase.com/pricing), [Netlify pricing](https://www.netlify.com/pricing/).

- Signup with a name, **email address**, and password, or continue with Google; email confirmation and password reset.
- Add, edit, pause, delete, and search subscriptions. Monthly, yearly, weekly, and one-time billing.
- Saved account data is available when the same user signs in on another phone, tablet, or computer.
- Optional email reminders **one calendar day before the due date**, including delivery to Gmail addresses.
- Reminder preferences per account and per subscription, with the account's timezone used across devices.
- Clearly labeled, interactive demo with sample data. Demo changes stay in the open tab and never send emails.

## 1. Run the website

Use Node.js 22 or newer. In this folder:

```powershell
npm ci
npm run setup
npm run dev
```

Open the local URL printed by Vite, normally **http://127.0.0.1:5173**. Without service configuration, click **Explore the demo**. Stop the dev server with Ctrl+C.

`npm run setup` creates `.env` from `.env.example` or adds missing configuration fields without overwriting existing settings.

## 2. Connect accounts and saved data

1. Create a project at [Supabase](https://supabase.com/dashboard).
2. Open its SQL Editor, paste the entire contents of [`supabase/schema.sql`](supabase/schema.sql), and run it **once**. It creates the tables, signup trigger, account access policies, and reminder queue. It also creates profiles for any existing accounts. This is an initial migration; rerunning it on an initialized project will fail safely and roll back. If you already ran the earlier version of this schema, pause the old scheduled function and run [`supabase/migrations/002_gmail_delivery.sql`](supabase/migrations/002_gmail_delivery.sql) **once** instead, then deploy this Gmail version. That upgrade holds previous pending/in-flight email attempts for review so they are not automatically resent through a new sender.
3. Find your project URL and **publishable key** in the project's API settings. A legacy `anon` key also works.
4. Edit `.env`:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

5. In Supabase Authentication, enable the email/password provider and keep **Confirm email** enabled.
6. To enable **Continue with Google**, open Authentication → Providers → Google and enable it. Create a Google OAuth **Web application** client in Google Cloud, add your local and production website origins, and set the Supabase callback URL shown in the provider panel (normally `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`) as the authorized redirect URI. Paste the Google client ID and client secret into Supabase only; never put the client secret in `.env` or frontend code. Supabase's [Google setup guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) has the exact screens.
7. In Authentication URL Configuration, set your production Site URL. Add both `http://127.0.0.1:5173/` and your production website URL to the allowed Redirect URLs. If you use `localhost`, add that exact address too. These URLs are required after Google redirects back to the site; see the official [redirect URL guide](https://supabase.com/docs/guides/auth/redirect-urls).
8. Configure Gmail as custom SMTP for confirmation and reset emails, using the settings in the next section. Supabase's built-in mail service restricts recipients; see the official [SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp).
9. Restart `npm run dev` after changing `.env`. Create and confirm an account, or choose Google, then sign in.

Subscriptions live in PostgreSQL and belong to the authenticated account. Row-level security blocks access to other users' records. The frontend fetches fresh data at login, when you return to the tab, and every 60 seconds while the page is visible. There is no browser-only storage of subscription records.

The publishable key is designed to be public. **Never use a Supabase secret or service-role key in a `VITE_` variable.** The browser bundle only needs the two public settings above. Never commit `.env`.

## 3. Optional super-admin data reset

The super-admin page lets one verified account clear any user's saved Subtrack data while keeping that user's Supabase login. It removes their subscriptions and associated reminder history, and resets reminder preference, timezone, and theme. It preserves the account, email, username, and name. The admin must type `RESET` before the operation runs.

1. In the Supabase SQL Editor, run [`supabase/migrations/005_admin_user_data_reset.sql`](supabase/migrations/005_admin_user_data_reset.sql) once.
2. In Netlify production environment variables, set `SUPER_ADMIN_EMAIL` to the exact, verified email address of the one admin account. Give this variable the Functions/Runtime scope.
3. Set `VITE_SUPER_ADMIN_EMAIL` to the same address with the Builds scope so the app shows the admin page to that account. This address is public app configuration; the server independently verifies the signed-in identity and checks `SUPER_ADMIN_EMAIL` before every admin request.
4. Redeploy the site. Sign in with that account and choose **User admin** in the sidebar.

The browser never receives the Supabase secret key. The server function uses it for the admin account list and the database reset. Never expose `SUPABASE_SECRET_KEY` under a `VITE_` name. Resetting data is destructive and cannot be undone from the app.

## 4. Set up Gmail/email reminders

Use **one Gmail account as the project's sender**. Users receive emails at the address they entered during signup; they never need to provide a Gmail App Password.

1. Choose the Google account that will send project emails, such as `your-project@gmail.com`. Enable **2-Step Verification** on that account, then create a **Google App Password** named `Subtrack`. Follow [Google's App Password instructions](https://support.google.com/accounts/answer/185833?hl=en). App Passwords are unavailable for some managed or Advanced Protection accounts; use an eligible sender account. Enter this generated password in server settings, not your regular Google password.
2. In Supabase Authentication's custom SMTP settings, enter:

   | Setting | Value |
   | --- | --- |
   | Sender email | Your project's Gmail address |
   | Sender name | `Subtrack` |
   | SMTP host | `smtp.gmail.com` |
   | SMTP port | `465` (TLS) |
   | SMTP username | Your project's full Gmail address |
   | SMTP password | The Google App Password, with display spaces removed |

   This sends account confirmations and password resets from your Gmail sender. The scheduled reminder function uses the same sender separately. [Google SMTP settings](https://developers.google.com/workspace/gmail/imap/imap-smtp).

3. In your Netlify project's environment variables, add:

   | Variable | Value | Used by |
   | --- | --- | --- |
   | `VITE_SUPABASE_URL` | Supabase project URL | Browser build |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable/anon key | Browser build |
   | `VITE_SUPER_ADMIN_EMAIL` | Verified admin account email | Browser build, optional |
   | `SUPABASE_URL` | Same project URL | Function |
   | `SUPABASE_SECRET_KEY` | Supabase secret key, or legacy service-role key | Function only |
   | `SUPER_ADMIN_EMAIL` | The same verified admin account email | Function only, optional |
   | `GMAIL_USER` | Your project's full Gmail address | Function only |
   | `GMAIL_APP_PASSWORD` | Google App Password (display spaces are accepted here) | Function only |
   | `SITE_URL` | Exact production HTTPS website URL | Function only |

   Make the `VITE_` variables available during builds and server-only variables available to Functions. If your Netlify plan doesn't offer per-feature variable scopes, add all of them to the production environment; only `VITE_` values are exposed by the browser build. Keep `GMAIL_APP_PASSWORD` and `SUPABASE_SECRET_KEY` server-only, without a `VITE_` prefix, and never put them in frontend code or share them in chat. Redeploy after changing environment variables. The earlier `RESEND_API_KEY` and `REMINDER_FROM` settings are no longer used.

4. Deploy the **whole project** using Netlify's build workflow, with `npm run build`, publish directory `dist`, and functions directory `netlify/functions`. [`netlify.toml`](netlify.toml) already sets these. Connect your Git repository to the current Netlify project to update the same URL. A drag-and-drop upload of `dist` alone will **not** install the reminder function.
5. Check that `send-reminders` appears in Netlify Functions with a **Scheduled** badge. Netlify runs it every 15 minutes on published production deploys. It doesn't run on a timer in `npm run dev` or Deploy Previews. See [Netlify scheduled functions](https://docs.netlify.com/build/functions/scheduled-functions/).
6. Enable email reminders in Settings and on each subscription that needs one.

The database selects subscriptions due **tomorrow in each account's timezone**, starting at 9 AM today. A due date of December 10 normally produces a reminder on December 9, around 9 AM. Retries continue during that local calendar day; large queues may arrive later. The reminder still runs when the user's browser is closed.

Only verified account addresses receive reminders. Paused subscriptions, completed one-time items, disabled account reminders, and disabled subscription reminders are excluded. Only the project owner configures the sender's App Password; signup passwords remain managed by Supabase.

Each subscription/due-date pair has one delivery record. Short leases prevent overlapping runs, and a record is marked `sending` before contacting Gmail. Explicit SMTP rejections and failures known to occur before delivery can retry. A successful SMTP acceptance is recorded as `sent`, so another run skips it. Each run claims at most 15 reminders and stops sending early enough to respect Netlify's scheduled-function timeout. Remaining unattempted leases expire for a later run.

SMTP has no guaranteed idempotency mechanism. If the connection fails during delivery, or Gmail accepts a message but the database write fails, the record becomes `uncertain` and is **not retried automatically**. An interrupted `sending` record also becomes `uncertain` after its lease expires. Check the sender's Gmail Sent folder and the corresponding `reminder_deliveries` row before resolving such a record. Mark it `sent` if delivery was accepted; reset it to `pending` only if you establish it was not accepted and it is still the day before renewal. The stable message ID helps identify it; it does not make Gmail deduplicate messages. `sent` means Gmail accepted the message, not guaranteed inbox placement.

Gmail applies daily sending limits shared by reminders, confirmation emails, resets, and other mail sent by that account. Google's current personal-account limit is up to 500 messages per day; blocks or quotas can stop delivery. See [Google's sending limits](https://developers.google.com/workspace/gmail/imap/imap-smtp). Free hosting/database quotas also apply, and Supabase Free projects can pause after inactivity. This setup is intended for a small demo or personal project.

## 4. Verify the live connection

1. Create an account with an email address you own and confirm the email.
2. Add a subscription on your computer. Sign in with the same account in a private window or on your phone: the same subscription should appear.
3. Create a different account: it should have an empty list and no access to the first account's data.
4. Opt in to email reminders and set one subscription's billing date to tomorrow in the account timezone. After 9 AM, use **Run now** for `send-reminders` in Netlify Functions. It can send real email to that account. Check the recipient's Inbox/Spam and the function's logs. Don't trigger it against other people's accounts while testing.
5. Run it again: the sent reminder should not be sent twice. Pause the subscription or opt out and confirm it no longer produces reminders.
6. Test the password reset email from the sign-in screen.

Your Supabase configuration, a Gmail sender with an App Password, and a production deployment are required for this live check. They are not included in the package. Automated tests run offline with a simulated SMTP sender; they do not send real emails.

## Commands and files

```powershell
npm test
npm run build
npm run preview
```

| File | Purpose |
| --- | --- |
| `index.html`, `src/`, `public/` | Frontend |
| `supabase/schema.sql` | PostgreSQL tables, access policies, and reminder queue |
| `netlify/functions/send-reminders.mjs` | Scheduled backend entry point |
| `netlify/lib/reminders.mjs` | Email rendering, delivery, and retries |
| `netlify/lib/gmail.mjs` | Gmail SMTP configuration; server only |
| `supabase/migrations/002_gmail_delivery.sql` | One-time upgrade for the earlier email backend |
| `.env.example` | Configuration template |
| `netlify.toml` | Netlify build, schedule, and response headers |
| `tests/` | Calendar math, real PostgreSQL policy/queue tests using PGlite, email worker, and frontend interaction tests |

Pausing/deleting in this tracker changes tracking and reminders only; it doesn't cancel billing with the subscription provider. Monthly totals are estimates (annual ÷ 12, weekly × 52 ÷ 12); one-time expenses are excluded. Different currencies are shown separately and never added together. Month-end and leap-day renewals clamp to the month's last day while keeping the original billing day for later months.

The empty `backend` file from the original folder is unused. The working backend is Supabase plus the Netlify function above.
