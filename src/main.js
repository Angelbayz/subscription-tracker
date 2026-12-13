import './styles.css';
import { client, configurationError } from './client.js';
import { authCallbackError } from './auth.js';
import { addDays, dateInTimezone, daysBetween, displayDate, escapeHtml as esc, money, monthlyAmount, nextDueDate, parseDate } from './billing.js';

const app = document.querySelector('#app');
const categories = ['Entertainment', 'Productivity', 'Lifestyle', 'Utilities', 'Other'];
const currencies = ['PHP', 'USD', 'SGD', 'EUR', 'GBP'];
const cadenceLabels = { weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly', once: 'One-time' };
const superAdminEmail = String(import.meta.env.VITE_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  stack: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2m4 0h2"/>',
  coffee: '<path d="M4 8h12v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Zm12 2h2a2.5 2.5 0 1 1 0 5h-2M3 21h15"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="m3 3 18 18M10.6 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a14 14 0 0 1-3 3.5M6.2 6.2C3.5 8 2 12 2 12s3.5 6 10 6c1.4 0 2.7-.3 3.8-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  settings: '<path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1M5.6 18.4l2.1-2.1m8.6-8.6 2.1-2.1"/><circle cx="12" cy="12" r="5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  moon: '<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  edit: '<path d="m15 5 4 4M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15l-1 5Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  logout: '<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4m6-4 4-4-4-4m-7 4h11"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  wallet: '<path d="M20 8V5a2 2 0 0 0-2-2L5 6a3 3 0 0 0-2 3v9a3 3 0 0 0 3 3h14V8H6a2 2 0 0 1 0-4"/><path d="M20 12h-5v5h5m-3-2.5h.01"/>',
  cloud: '<path d="M6 18a5 5 0 0 1-1-9 7 7 0 0 1 13-1 5 5 0 0 1 0 10"/><path d="m9 15 3-3 3 3m-3-3v9"/>',
  leaf: '<path d="M20 3C7 2 1 10 7 17s15-1 13-14ZM7 17 3 21m4-4 8-8"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
};
const icon = (name, className = '') => `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.stack}</svg>`;
const logo = () => `<span class="logo-mark" aria-hidden="true">s</span><span class="logo-name">subscription tracker</span>`;
function savedTheme() {
  try { return localStorage.getItem('subtrack-theme') === 'dark' ? 'dark' : 'light'; }
  catch { return 'light'; }
}

const state = { user: null, profile: null, subscriptions: [], adminUsers: [], adminLoading: false, adminError: '', adminSearch: '', demo: false, view: 'overview', pendingEmail: '', filter: 'all', search: '', loading: true, error: '', authMode: 'login', recovering: false, authError: authCallbackError(location.href), theme: savedTheme() };

function isSuperAdmin() {
  return Boolean(!state.demo && superAdminEmail && state.user?.email?.trim().toLowerCase() === superAdminEmail);
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', state.theme === 'dark' ? '#111815' : '#155e48');
}

function themeToggleMarkup() {
  const dark = state.theme === 'dark';
  return `<button type="button" class="theme-toggle" data-action="toggle-theme" aria-pressed="${dark}" aria-label="Switch to ${dark ? 'light' : 'dark'} mode">${icon(dark ? 'sun' : 'moon')}<span>${dark ? 'Light mode' : 'Dark mode'}</span><span class="theme-switch" aria-hidden="true"><span></span></span></button>`;
}

applyTheme();
let loadVersion = 0;
let toastTimer;

function toast(message, isError = false) {
  const el = document.querySelector('#toast');
  el.textContent = message;
  el.className = `visible${isError ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 5000);
}

function today() { return dateInTimezone(new Date(), state.profile?.timezone || 'Asia/Manila'); }
function initial(name) { return (name || 'You').trim().slice(0, 1).toUpperCase(); }
function initials(name) { return name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase(); }
function serviceColor(name) { return [...name].reduce((total, character) => total + character.charCodeAt(0), 0) % 6; }
function badge(subscription, small = false) { return `<span class="service-badge color-${serviceColor(subscription.name)}${small ? ' small' : ''}" aria-hidden="true">${esc(initials(subscription.name))}</span>`; }
function active() { return state.subscriptions.filter((item) => item.status === 'active' && (item.cadence !== 'once' || item.billing_date >= today())); }
function upcoming(days = 7) {
  const current = today();
  return active().map((item) => ({ ...item, due: nextDueDate(item, current) }))
    .filter((item) => item.due && daysBetween(current, item.due) <= days)
    .sort((a, b) => a.due.localeCompare(b.due));
}
function totals(items, getAmount = (item) => Number(item.amount)) {
  const sums = new Map();
  for (const item of items) sums.set(item.currency, (sums.get(item.currency) || 0) + getAmount(item));
  if (!sums.size) sums.set('PHP', 0);
  return [...sums].sort(([a], [b]) => a === 'PHP' ? -1 : b === 'PHP' ? 1 : a.localeCompare(b));
}
function amountLines(items, getAmount) {
  return totals(items, getAmount).map(([currency, amount], index) => `<span class="${index ? 'extra-amount' : ''}">${esc(money(amount, currency))}</span>`).join('');
}
function dueLabel(due) {
  if (!due) return 'Completed';
  const days = daysBetween(today(), due);
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
}

function renderAuth(message = '') {
  const signup = state.authMode === 'signup';
  const reset = state.authMode === 'reset';
  app.innerHTML = `<main class="auth-page">
    <section class="auth-story"><a class="brand" href="/" aria-label="Subscription Tracker home">${logo()}</a><a class="mobile-auth-brand" href="/" aria-label="Subscription Tracker home"><span class="mobile-auth-mark">${icon('coffee')}</span><span>subscription tracker</span></a>
      <div class="auth-story-content"><div class="mobile-auth-intro"><h1>Track bills.</h1><p>Simple subscription tracking.</p></div><span class="eyebrow light">A LITTLE LESS TO KEEP IN MIND</span><h1>Your subscriptions.<br>Your peace of mind.</h1><p>One place for the things you subscribe to.<br>A heads-up before it’s time to renew.</p>
      <div class="preview-card"><div class="preview-card-head">${icon('bell')}<span>RIGHT ON TIME</span><span class="preview-check">${icon('check')}</span></div><strong>A little heads-up.</strong><p>Your next subscription renews tomorrow.<br>We’ll remind you in your inbox.</p><div class="preview-footer">One less thing to remember <span>✦</span></div></div>
      <div class="auth-features"><span>${icon('cloud')} Saved across devices</span><span>${icon('bell')} Email reminders</span></div></div><span class="auth-bottom">Made for a more organized everyday.</span>
    </section>
    <section class="auth-panel"><div class="auth-form-wrap"><span class="eyebrow">YOUR EVERYDAY, ORGANIZED</span><h2>${reset ? 'Forgot your password?' : signup ? 'Make room for clarity.' : 'Welcome back.'}</h2><p class="muted auth-desktop-subtitle">${reset ? 'We’ll email you a link to reset it.' : signup ? 'Create your account. Keep everything together.' : 'Sign in to see what’s coming up.'}</p><p class="muted auth-mobile-subtitle">${reset ? 'Reset your password to continue.' : signup ? 'Create an account to continue.' : 'Log in to continue'}</p>
    ${!reset ? `<div class="auth-tabs" aria-label="Account options"><button data-action="auth-login" class="${!signup ? 'selected' : ''}" type="button"><span class="auth-label-desktop">Sign in</span><span class="auth-label-mobile">Log in</span></button><button data-action="auth-signup" class="${signup ? 'selected' : ''}" type="button"><span class="auth-label-desktop">Create account</span><span class="auth-label-mobile">Sign up</span></button></div>` : ''}
    ${!reset ? `<button class="button google-button full" data-action="google-login" type="button"><img src="/google.svg" width="18" height="18" alt="" /><span>Continue with Google</span></button><p class="form-error" id="google-auth-error" role="alert">${esc(state.authError)}</p><div class="divider auth-divider"><span>OR CONTINUE WITH EMAIL</span></div>` : ''}
    <form id="auth-form">
      ${signup ? '<label>Full name<input name="full_name" autocomplete="name" placeholder="Your name" maxlength="80" required /></label>' : ''}
      <label>Email address<input name="email" type="email" autocomplete="email" placeholder="you@example.com" maxlength="254" required /></label>
      ${!reset ? `<label>Password<div class="password-field"><input name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="${signup ? '8' : '1'}" maxlength="128" placeholder="${signup ? 'At least 8 characters' : 'Your password'}" required /><button type="button" class="password-visibility" data-action="toggle-password" aria-label="Show password">${icon('eye')}</button></div></label>` : ''}
      ${signup ? `<label class="checkbox-card"><input name="email_reminders" type="checkbox" checked /><span><strong>A heads-up before renewal</strong><small>Email me one day before each due date. You can change this anytime.</small></span></label>` : !reset ? '<div class="auth-account-help"><button class="text-button forgot" data-action="auth-reset" type="button">Forgot password?</button><button class="text-button resend-confirmation" data-action="auth-resend-confirmation" type="button">Resend confirmation email</button></div>' : ''}
      <p class="form-error" role="alert" id="auth-error">${esc(message)}</p><button class="button primary full" type="submit">${reset ? 'Send reset link' : signup ? '<span class="auth-label-desktop">Create account</span><span class="auth-label-mobile">Sign up</span>' : '<span class="auth-label-desktop">Sign in</span><span class="auth-label-mobile">Log in</span>'}</button>
    </form>
    ${reset ? '<button class="text-button auth-back" data-action="auth-login" type="button">Back to sign in</button>' : ''}
    <p class="auth-note">Your subscriptions follow your account,<br>wherever you sign in.</p>
    ${!client ? `<p class="setup-note">${esc(configurationError || 'Account sign-in is awaiting setup.')}</p>` : ''}
    </div></section></main>`;
}

function render() {
  if (!state.user) { renderAuth(); return; }
  const name = state.profile?.full_name || state.user.user_metadata?.full_name || 'Your account';
  app.innerHTML = `<div class="app-shell">
    <header class="mobile-topbar"><div class="mobile-topbar-row"><a class="brand" href="#overview" data-action="view-overview">${logo()}</a><button class="mobile-menu-toggle icon-button" data-action="toggle-menu" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="sidebar-navigation">${icon('menu')}</button></div></header>
    <aside class="sidebar" id="app-sidebar"><div class="sidebar-header"><a class="brand" href="#overview" data-action="view-overview">${logo()}</a><button class="sidebar-close icon-button" data-action="close-menu" type="button" aria-label="Close navigation">${icon('close')}</button></div><div class="workspace-label">YOUR WORKSPACE</div>
      <nav id="sidebar-navigation" aria-label="Main navigation">${[['overview', 'grid', 'Overview'], ['subscriptions', 'stack', 'Subscriptions'], ['upcoming', 'calendar', 'Upcoming'], ['profile', 'user', 'Profile'], ['settings', 'settings', 'Settings'], ...(isSuperAdmin() ? [['admin', 'settings', 'User admin']] : [])].map(([view, image, label]) => `<button type="button" data-action="view-${view}" class="nav-item ${state.view === view ? 'active' : ''}" ${state.view === view ? 'aria-current="page"' : ''}>${icon(image)}<span>${label}</span>${view === 'subscriptions' ? `<span class="nav-count">${state.subscriptions.length}</span>` : ''}</button>`).join('')}</nav>
      ${themeToggleMarkup()}
      <div class="account"><span class="avatar">${esc(initial(name))}</span><div><strong>${esc(name)}</strong><span>${state.demo ? 'Demo workspace' : esc(state.user.email)}</span></div><button type="button" class="icon-button" data-action="logout" aria-label="${state.demo ? 'Exit demo' : 'Sign out'}">${icon('logout')}</button></div>
    </aside><button class="sidebar-backdrop" data-action="close-menu" type="button" aria-label="Close navigation" tabindex="-1"></button>
    <div class="main-area"><header class="topbar"><div class="topbar-right"><span class="current-date">${icon('calendar')}${displayDate(today(), { weekday: 'short', year: 'numeric' })}</span><button type="button" class="avatar small-avatar profile-shortcut" data-action="view-profile" aria-label="Open your profile">${esc(initial(name))}</button></div></header>
      ${state.demo ? `<div class="demo-banner"><span><strong>You’re exploring the demo.</strong> Changes stay in this tab.</span><button type="button" data-action="leave-demo">${client ? 'Sign in to save' : 'Back to sign in'}</button></div>` : ''}
      <main id="main-content" class="content" tabindex="-1">${content()}</main>
    </div></div>`;
}

function setMobileMenu(open, restoreFocus = false) {
  const shell = document.querySelector('.app-shell');
  const toggle = document.querySelector('.mobile-menu-toggle');
  if (!shell || !toggle) return;
  shell.classList.toggle('menu-open', open);
  document.body.classList.toggle('mobile-menu-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  toggle.innerHTML = icon(open ? 'close' : 'menu');
  if (open) document.querySelector('#sidebar-navigation .nav-item')?.focus();
  else if (restoreFocus) toggle.focus();
}

function content() {
  if (state.loading) return '<div class="loading-state" role="status"><span class="spinner"></span>Gathering your subscriptions…</div>';
  if (state.error) return `<div class="empty-state"><span class="empty-icon">${icon('cloud')}</span><h2>We couldn’t load your subscriptions.</h2><p>${esc(state.error)}</p><button class="button primary" data-action="retry" type="button">Try again</button></div>`;
  if (state.view === 'settings') return settingsContent();
  if (state.view === 'profile') return profileContent();
  if (state.view === 'admin' && isSuperAdmin()) return adminContent();
  if (state.view === 'overview') return overviewContent();
  const pageHeading = `<div class="page-heading"><div><span class="eyebrow">YOUR SUBSCRIPTIONS</span><h1>${state.view === 'upcoming' ? 'Upcoming Payments.' : 'My Subscriptions.'}</h1><p>${state.view === 'upcoming' ? 'Your next renewals, all in one place.' : 'Manage recurring costs, billing dates, and notes.'}</p></div></div>`;
  return `${pageHeading}${subscriptionPanel()}`;
}

function overviewContent() {
  const recurring = active().filter((subscription) => subscription.cadence !== 'once');
  const nextPayment = active().map((subscription) => ({ ...subscription, due: nextDueDate(subscription, today()) }))
    .filter((subscription) => subscription.due)
    .sort((a, b) => a.due.localeCompare(b.due))[0];
  const nextDate = nextPayment ? displayDate(nextPayment.due, { month: 'short', day: 'numeric' }) : '—';
  return `<section class="allowance-hero"><div class="allowance-hero-copy"><h1>Track, Manage,<br>and Save Your Monthly Allowance.</h1><p>Stay in control of your subscriptions!</p></div><div class="allowance-hero-art" aria-hidden="true"><span class="hero-orbit"></span><span class="hero-phone"><span></span><span></span><span></span><span></span></span></div></section><section class="stats original-stats" aria-label="Subscription summary"><article class="stat-card"><div class="stat-label">Total Subscriptions <span>${icon('stack')}</span></div><div class="stat-amount">${state.subscriptions.length}</div><p>Subscriptions in your tracker</p></article><article class="stat-card featured"><div class="stat-label">Monthly Cost <span>${icon('wallet')}</span></div><div class="stat-amount">${amountLines(recurring, monthlyAmount)}</div><p>Estimated monthly recurring expenses</p></article><article class="stat-card"><div class="stat-label">Next Payment <span>${icon('calendar')}</span></div><div class="stat-amount">${esc(nextDate)}</div><p>${nextPayment ? esc(nextPayment.name) : 'No upcoming payments'}</p></article></section>${subscriptionPanel()}<div class="overview-bottom-panels">${categoryPanel()}${upcomingPaymentsPanel()}</div>`;
}

function subscriptionPanel() {
  const isOverview = state.view === 'overview';
  const isUpcoming = state.view === 'upcoming';
  const panelTitle = isUpcoming ? 'Upcoming Payments' : 'My Subscriptions';
  const filterControls = !isOverview && !isUpcoming ? `<div class="table-controls"><div class="filter-tabs" aria-label="Filter subscriptions">${['all', 'active', 'paused'].map((filter) => `<button class="${state.filter === filter ? 'selected' : ''}" data-action="filter-${filter}" type="button">${filter === 'all' ? 'All subscriptions' : filter[0].toUpperCase() + filter.slice(1)}</button>`).join('')}</div></div>` : '';
  return `<section class="panel subscriptions-panel subscription-table-panel"><div class="panel-heading subscription-panel-heading"><h2>${panelTitle}</h2><div class="subscription-panel-actions">${!isUpcoming ? `<button class="button primary" data-action="add" type="button">${icon('plus')}Add Subscription</button>` : ''}<label class="topbar-search subscription-page-search">${icon('search')}<input id="subscription-page-search" data-subscription-search name="subscription_search" type="search" placeholder="Search by name, category, or notes" value="${esc(state.search)}" aria-label="Search subscriptions" autocomplete="off" /></label></div></div>${filterControls}<div id="subscription-list">${subscriptionList()}</div></section>`;
}

function subscriptionList() {
  let items = state.view === 'upcoming' ? upcoming() : state.subscriptions;
  if (state.filter !== 'all' && state.view !== 'upcoming') items = items.filter((item) => item.status === state.filter && (state.filter !== 'active' || item.cadence !== 'once' || item.billing_date >= today()));
  const search = state.search.toLowerCase().trim();
  if (search) items = items.filter((item) => [
    item.name, item.category, item.notes, item.currency, item.cadence,
    item.status, item.amount, item.billing_date,
  ].filter((value) => value !== null && value !== undefined).join(' ').toLowerCase().includes(search));
  items = [...items].sort((a, b) => (nextDueDate(a, today()) || '9999').localeCompare(nextDueDate(b, today()) || '9999'));
  if (!items.length) return `<div class="empty-state compact"><span class="empty-icon">${icon(search ? 'search' : 'stack')}</span><h3>${search ? 'No matches just yet.' : state.view === 'upcoming' ? 'No upcoming payments.' : state.filter === 'paused' ? 'Nothing on pause.' : 'Start with your first subscription.'}</h3><p>${search ? 'Try another name or category.' : state.view === 'upcoming' ? 'Your upcoming payments will appear here.' : state.filter === 'paused' ? 'Paused subscriptions will appear here.' : 'A streaming service, your favorite app, or anything recurring.'}</p>${!search && state.view !== 'upcoming' && state.filter !== 'paused' ? '<button class="button secondary" data-action="add" type="button">Add a subscription</button>' : ''}</div>`;
  return `<div class="table-scroll"><table class="original-subscription-table"><thead><tr><th scope="col">Service / App</th><th scope="col">Monthly Cost</th><th scope="col">Billing Date</th><th scope="col">Frequency</th><th scope="col">Status</th><th scope="col">Notes</th><th scope="col">Action</th></tr></thead><tbody>${items.map((item) => {
    const due = nextDueDate(item, today());
    const completed = !due && item.cadence === 'once';
    const billingDate = due || item.billing_date;
    const monthlyCost = item.cadence === 'once' ? '—' : money(monthlyAmount(item), item.currency);
    return `<tr><td><div class="service-cell">${badge(item)}<div><strong>${esc(item.name)}</strong><span>${esc(item.category)}</span></div></div></td><td><strong class="amount">${esc(monthlyCost)}</strong></td><td><strong class="due-date">${displayDate(billingDate, { month: 'short', day: 'numeric' })}</strong>${item.status === 'paused' ? '<span class="cell-meta">Paused</span>' : ''}</td><td>${cadenceLabels[item.cadence]}</td><td><span class="status-badge ${item.status === 'paused' || completed ? 'paused' : 'active'}">${item.status === 'paused' ? 'Paused' : completed ? 'Completed' : 'Active'}</span></td><td class="subscription-notes">${esc(item.notes || '—')}</td><td><button class="icon-button remove-button" data-action="delete" data-id="${esc(item.id)}" aria-label="Remove ${esc(item.name)}" type="button">${icon('close')}</button></td></tr>`;
  }).join('')}</tbody></table></div><div class="table-bottom subscription-total"><strong>${state.view === 'upcoming' ? 'Total Upcoming Payments:' : 'Total Monthly Subscription Expenses:'}</strong><div class="subscription-total-amount">${amountLines(items.filter((item) => item.status === 'active' && item.cadence !== 'once'), monthlyAmount)}</div></div>`;
}

function renewalPanel() {
  const next = upcoming(30).slice(0, 4);
  return `<section class="panel renewal-panel overview-renewals"><div class="panel-heading"><div><h2>Upcoming renewals</h2><p>Next payments due soon</p></div><span class="panel-icon">${icon('calendar')}</span></div><div class="renewal-list">${next.length ? next.map((item) => `<button class="renewal-item" data-action="edit" data-id="${esc(item.id)}" type="button">${badge(item, true)}<span class="renewal-name"><strong>${esc(item.name)}</strong><span>${displayDate(item.due)} · ${dueLabel(item.due)}</span></span><strong>${esc(money(item.amount, item.currency))}</strong><span class="renewal-status">${item.cadence === 'once' ? 'One-time' : 'Auto-renewing'}</span></button>`).join('') : '<p class="panel-empty">No renewals in the next 30 days. Enjoy the breathing room.</p>'}</div><button class="panel-link" data-action="view-upcoming" type="button">View all upcoming renewals ${icon('chevron')}</button></section>`;
}

function categoryPanel() {
  const current = active().filter((item) => item.cadence !== 'once');
  const groups = categories.map((name, index) => {
    const items = current.filter((item) => item.category === name);
    return { name, index, items, count: items.length, value: items.reduce((sum, item) => sum + monthlyAmount(item), 0) };
  }).filter((group) => group.count);
  const totalValue = groups.reduce((sum, group) => sum + group.value, 0);
  return `<section class="panel category-panel"><div class="panel-heading"><h2>Subscription Summary</h2></div><div class="category-bar" aria-hidden="true">${groups.map((group) => `<span class="category-${group.index}" style="flex:${group.value || group.count}"></span>`).join('')}</div><div class="category-legend">${groups.length ? groups.map((group) => `<div><span class="category-dot category-${group.index}"></span><span>${esc(group.name)}</span><strong>${amountLines(group.items, monthlyAmount)}</strong></div>`).join('') : '<p class="panel-empty">Your subscription summary will appear here.</p>'}</div><p class="category-note">${totalValue ? 'Monthly costs by category.' : 'Add a subscription to start your summary.'}</p></section>`;
}

function upcomingPaymentsPanel() {
  const payments = upcoming(365).slice(0, 5);
  return `<section class="panel upcoming-payments-panel"><div class="panel-heading"><h2>Upcoming Payments</h2></div><div class="payment-list">${payments.length ? payments.map((item) => `<button class="payment-row" data-action="edit" data-id="${esc(item.id)}" type="button">${badge(item, true)}<span class="payment-name"><strong>${esc(item.name)}</strong><span>${displayDate(item.due, { month: 'short', day: 'numeric' })} · ${cadenceLabels[item.cadence]}</span></span><strong class="amount">${esc(money(item.amount, item.currency))}</strong></button>`).join('') : '<p class="panel-empty payment-empty">No upcoming payments.</p>'}</div><button class="panel-link" data-action="view-upcoming" type="button">View all upcoming payments ${icon('chevron')}</button></section>`;
}

function profileContent() {
  const name = state.profile?.full_name || state.user.user_metadata?.full_name || 'Your account';
  const email = state.user.email || '';
  return `<div class="page-heading"><div><span class="eyebrow">YOUR ACCOUNT</span><h1>Your profile.</h1><p>Your details and reminder preferences at a glance.</p></div><button class="button secondary" data-action="view-settings" type="button">Edit profile</button></div><section class="panel profile-panel"><div class="profile-summary"><span class="avatar profile-avatar">${esc(initials(name))}</span><div><h2>${esc(name)}</h2><p>Subscription Tracker account</p></div></div><div class="profile-details"><article><span>Full name</span><strong>${esc(name)}</strong></article><article><span>Email address</span><strong>${esc(email)}</strong></article><article><span>Reminder preference</span><strong>${state.profile.email_reminders ? 'Email reminders are on' : 'Email reminders are off'}</strong></article><article><span>Your timezone</span><strong>${esc(state.profile.timezone || 'Asia/Manila')}</strong></article></div><button class="button primary" data-action="view-settings" type="button">Edit account and reminders</button></section>`;
}

function settingsContent() {
  const profile = state.profile;
  const zones = [...new Set([profile.timezone, 'Asia/Manila', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles', 'UTC', ...(Intl.supportedValuesOf?.('timeZone') || [])])].sort();
  return `<div class="page-heading"><div><span class="eyebrow">MAKE IT YOURS</span><h1>A little more personal.</h1><p>Your account, your preferences, your peace of mind.</p></div></div><section class="panel settings-panel"><form id="settings-form"><div class="settings-section"><h2>Your account</h2><p class="muted">These details follow you across devices.</p><div class="form-grid"><label>Full name<input name="full_name" autocomplete="name" maxlength="80" value="${esc(profile.full_name)}" required /></label><label>Email address<input name="email" type="email" autocomplete="email" maxlength="254" value="${esc(state.pendingEmail || state.user.email)}" ${state.pendingEmail ? 'disabled' : ''} required /><span class="field-help">${state.pendingEmail ? `Confirm the email change from ${esc(state.pendingEmail)} before editing it again.` : 'Changing this starts email verification. Reminders keep going to your current verified address until you confirm.'}</span></label></div></div><div class="settings-section"><h2>A heads-up before renewal</h2><p class="muted">One less date to keep in mind.</p><label class="checkbox-card"><input name="email_reminders" type="checkbox" ${profile.email_reminders ? 'checked' : ''} /><span><strong>Email reminders</strong><small>Email me one day before each due date at my verified account email. Reminder time starts at 9 AM in my timezone.</small></span></label><label class="timezone-label">Your timezone<select name="timezone">${zones.map((zone) => `<option value="${esc(zone)}" ${profile.timezone === zone ? 'selected' : ''}>${esc(zone.replaceAll('_', ' '))}</option>`).join('')}</select><span class="field-help">Used for renewal dates and reminder timing on every device.</span></label></div><p class="form-error" role="alert"></p><button class="button primary" type="submit">Save preferences</button></form></section>`;
}

function adminContent() {
  const search = state.adminSearch.trim().toLowerCase();
  const users = state.adminUsers.filter((user) => !search || `${user.fullName} ${user.email}`.toLowerCase().includes(search));
  return `<div class="page-heading admin-page-heading"><div><span class="eyebrow">SUPER ADMIN</span><h1>User accounts.</h1><p>Reset saved app data while keeping each person’s login.</p></div><button class="button secondary" data-action="admin-refresh" type="button">${icon('cloud')}Refresh list</button></div><section class="panel admin-panel"><div class="panel-heading"><div><h2>Manage user data</h2><p>Reset removes subscriptions and restores app preferences. It keeps the account, username, name, and email.</p></div><span class="nav-count">${state.adminUsers.length} users</span></div><label class="admin-search topbar-search">${icon('search')}<input id="admin-user-search" data-admin-search type="search" placeholder="Search by name or email" value="${esc(state.adminSearch)}" aria-label="Search users" /></label><div id="admin-user-list">${adminUserRows(users)}</div></section>`;
}

function adminUserRows(users) {
  if (state.adminLoading) return '<div class="loading-state" role="status"><span class="spinner"></span>Loading user accounts…</div>';
  if (state.adminError) return `<div class="empty-state compact"><h3>Couldn’t load user accounts.</h3><p>${esc(state.adminError)}</p><button class="button secondary" data-action="admin-refresh" type="button">Try again</button></div>`;
  if (!users.length) return `<div class="empty-state compact"><h3>${state.adminUsers.length ? 'No matching users.' : 'No user accounts found.'}</h3><p>${state.adminUsers.length ? 'Try a different name or email.' : 'Accounts will appear here when they exist in Supabase.'}</p></div>`;
  return `<div class="admin-user-list">${users.map((user) => {
    const isSelf = user.id === state.user?.id;
    return `<article class="admin-user-row"><div class="admin-user-avatar" aria-hidden="true">${esc(initial(user.fullName || user.email))}</div><div class="admin-user-identity"><strong>${esc(user.fullName || 'No name set')}${isSelf ? ' (you)' : ''}</strong><span>${esc(user.email || 'No email')}</span></div><div class="admin-user-meta"><span>${esc(user.providers.map((provider) => provider === 'google' ? 'Google' : provider === 'email' ? 'Email' : provider).join(' · ') || 'Account')}</span><span>Joined ${esc(user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'unknown')}</span></div><button class="button secondary admin-reset-button" data-action="admin-reset" data-user-id="${esc(user.id)}" type="button">Reset data</button></article>`;
  }).join('')}</div>`;
}

function adminResetDialog(user) {
  if (!user) return;
  openDialog(`<div class="dialog-heading"><div><span class="eyebrow">USER DATA RESET</span><h2 id="dialog-title">Reset ${esc(user.fullName || user.email)}?</h2></div><button class="icon-button" data-action="close-dialog" aria-label="Close dialog" type="button">${icon('close')}</button></div><p class="muted">This permanently removes this user’s saved subscriptions and reminder history. Email reminders turn off, and theme and timezone return to their defaults. Their Supabase login, email, username, and name stay intact.</p><form id="admin-reset-form" data-user-id="${esc(user.id)}"><label>Type <strong>RESET</strong> to continue<input name="confirmation" autocomplete="off" placeholder="RESET" pattern="RESET" required /></label><p class="form-error" role="alert"></p><div class="dialog-actions end"><button class="button secondary" data-action="close-dialog" type="button">Cancel</button><button class="button danger-button" type="submit">Reset app data</button></div></form>`);
}

function openDialog(body, labelId = 'dialog-title') {
  closeDialog();
  const dialog = document.createElement('dialog');
  dialog.id = 'app-dialog';
  dialog.setAttribute('aria-labelledby', labelId);
  dialog.innerHTML = body;
  document.body.append(dialog);
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}
function closeDialog() { document.querySelector('#app-dialog')?.close(); }

function subscriptionDialog(id) {
  const item = state.subscriptions.find((subscription) => subscription.id === id);
  if (id && !item) return;
  const value = item || { name: '', amount: '', currency: 'PHP', cadence: 'monthly', billing_date: addDays(today(), 1), category: 'Entertainment', status: 'active', reminder_enabled: true, notes: '' };
  const options = (values, selected, labels = {}) => values.map((option) => `<option value="${esc(option)}" ${selected === option ? 'selected' : ''}>${esc(labels[option] || option)}</option>`).join('');
  openDialog(`<div class="dialog-heading"><div><span class="eyebrow">KEEP EVERYTHING TOGETHER</span><h2 id="dialog-title">${item ? 'Edit subscription' : 'A new little commitment.'}</h2></div><button class="icon-button" data-action="close-dialog" aria-label="Close dialog" type="button">${icon('close')}</button></div><form id="subscription-form" data-id="${esc(id || '')}"><label>Subscription name<input name="name" value="${esc(value.name)}" maxlength="80" placeholder="e.g. Spotify, Netflix, iCloud" required autofocus /></label><div class="form-grid"><label>Amount<input name="amount" type="number" value="${esc(value.amount)}" min="0" max="9999999999.99" step="0.01" placeholder="0.00" required /></label><label>Currency<select name="currency">${options(currencies, value.currency)}</select></label></div><div class="form-grid"><label>Billing cycle<select name="cadence">${options(Object.keys(cadenceLabels), value.cadence, cadenceLabels)}</select></label><label>Billing date<input name="billing_date" type="date" value="${esc(value.billing_date)}" min="2000-01-01" max="2100-12-31" required /></label></div><p class="field-help billing-help">Use the original or next billing date. Recurring dates roll forward automatically, keeping the original billing day.</p><div class="form-grid"><label>Category<select name="category">${options(categories, value.category)}</select></label><label>Status<select name="status">${options(['active', 'paused'], value.status, { active: 'Active', paused: 'Paused' })}</select></label></div><label>Notes <span class="optional">(optional)</span><textarea name="notes" maxlength="500" rows="2" placeholder="Plan details or a little reminder for yourself">${esc(value.notes)}</textarea></label><label class="checkbox-card"><input name="reminder_enabled" type="checkbox" ${value.reminder_enabled ? 'checked' : ''} /><span><strong>Remind me one day before</strong><small>${state.profile.email_reminders ? 'We’ll send a reminder to your account email.' : 'Enable email reminders in Settings to receive these.'}</small></span></label><p class="form-error" role="alert"></p><div class="dialog-actions">${item ? `<button class="text-button danger" data-action="delete" data-id="${esc(id)}" type="button">Delete subscription</button>` : '<span></span>'}<div><button class="button secondary" data-action="close-dialog" type="button">Cancel</button><button class="button primary" type="submit">${item ? 'Save changes' : 'Add subscription'}</button></div></div></form>`);
}

function deleteDialog(id) {
  const item = state.subscriptions.find((subscription) => subscription.id === id);
  if (!item) return;
  openDialog(`<div class="dialog-heading"><h2 id="dialog-title">Remove ${esc(item.name)}?</h2><button class="icon-button" data-action="close-dialog" aria-label="Close dialog" type="button">${icon('close')}</button></div><p class="muted">This removes it from your tracker and stops its reminders. You can add it again anytime. It doesn’t cancel your subscription with the provider.</p><form id="delete-form" data-id="${esc(id)}"><p class="form-error" role="alert"></p><div class="dialog-actions end"><button class="button secondary" data-action="close-dialog" type="button">Keep subscription</button><button class="button danger-button" type="submit">Remove subscription</button></div></form>`);
}

function recoveryDialog() {
  openDialog(`<div class="dialog-heading"><h2 id="dialog-title">Choose a new password.</h2></div><form id="recovery-form"><label>New password<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" placeholder="At least 8 characters" required autofocus /></label><p class="form-error" role="alert"></p><button class="button primary full" type="submit">Save new password</button></form>`);
}

async function fetchSubscriptions(userId) {
  const records = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from('subscriptions').select('*').eq('user_id', userId)
      .order('created_at', { ascending: false }).order('id').range(offset, offset + 999);
    if (error) throw error;
    records.push(...data);
    if (data.length < 1000) return records;
  }
}

async function loadData() {
  if (state.demo || !state.user) return;
  const userId = state.user.id;
  const version = ++loadVersion;
  try {
    const [profileResult, subscriptions] = await Promise.all([
      client.from('profiles').select('*').eq('id', userId).single(),
      fetchSubscriptions(userId),
    ]);
    if (version !== loadVersion || state.user?.id !== userId || state.demo) return;
    if (profileResult.error) throw profileResult.error;
    state.profile = profileResult.data;
    if (state.profile.theme === 'dark' || state.profile.theme === 'light') {
      state.theme = state.profile.theme;
    } else if (Object.hasOwn(state.profile, 'theme')) {
      // Existing accounts keep the device's current choice the first time the
      // shared preference column is available.
      state.theme = savedTheme();
      try {
        const { error: themeError } = await client.from('profiles').update({ theme: state.theme }).eq('id', userId);
        if (!themeError) state.profile.theme = state.theme;
      } catch { /* The account still opens with its local theme. */ }
    }
    applyTheme();
    try { localStorage.setItem('subtrack-theme', state.theme); } catch { /* The account preference remains active for this page view. */ }
    state.subscriptions = subscriptions;
    state.error = '';
  } catch {
    if (version !== loadVersion || state.user?.id !== userId) return;
    state.error = 'Check your connection and try again. If this is a new installation, finish the account setup first.';
  }
  state.loading = false;
  // Keep open forms and typed searches in place during background refreshes.
  if (state.error || !document.querySelector('.app-shell') || document.querySelector('.loading-state')) render();
  else refreshContent();
}

async function requestAdminUsers(method = 'GET', body) {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error('Your session expired. Sign in again to continue.');
  const response = await fetch('/.netlify/functions/admin-users', {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The admin request could not be completed.');
  return result;
}

async function loadAdminUsers() {
  if (!isSuperAdmin()) return;
  state.adminLoading = true;
  state.adminError = '';
  if (state.view === 'admin') refreshContent();
  try {
    const result = await requestAdminUsers();
    state.adminUsers = result.users;
  } catch (error) {
    state.adminError = error.message || 'Check your connection and try again.';
  } finally {
    state.adminLoading = false;
    if (state.view === 'admin') refreshContent();
  }
}

function refreshContent() {
  if (!state.user) return;
  const searchFocused = document.activeElement?.id === 'search';
  const position = searchFocused ? document.activeElement.selectionStart : null;
  const el = document.querySelector('#main-content');
  if (el && !(state.view === 'settings' && document.querySelector('#settings-form'))) el.innerHTML = content();
  if (searchFocused) {
    const search = document.querySelector('#search');
    search?.focus();
    if (search?.type === 'text') search.setSelectionRange(position, position);
  }
}

function enterDemo() {
  ++loadVersion;
  const date = dateInTimezone(new Date(), 'Asia/Manila');
  state.demo = true;
  state.user = { id: 'demo', email: 'jamie@example.com' };
  state.profile = { full_name: 'Jamie Rivera', timezone: 'Asia/Manila', email_reminders: true, theme: state.theme };
  state.subscriptions = [
    { id: 'demo-1', name: 'Netflix', amount: 399, category: 'Entertainment', billing_date: addDays(date, 1), currency: 'PHP', cadence: 'monthly', status: 'active', reminder_enabled: true, notes: 'Standard plan' },
    { id: 'demo-2', name: 'Spotify', amount: 149, category: 'Entertainment', billing_date: addDays(date, 4), currency: 'PHP', cadence: 'monthly', status: 'active', reminder_enabled: true, notes: 'Music for the everyday' },
    { id: 'demo-3', name: 'Notion', amount: 250, category: 'Productivity', billing_date: addDays(date, 9), currency: 'PHP', cadence: 'monthly', status: 'active', reminder_enabled: true, notes: '' },
    { id: 'demo-4', name: 'iCloud+', amount: 49, category: 'Utilities', billing_date: addDays(date, 14), currency: 'PHP', cadence: 'monthly', status: 'active', reminder_enabled: true, notes: '' },
    { id: 'demo-5', name: 'Canva Pro', amount: 2490, category: 'Productivity', billing_date: addDays(date, 22), currency: 'PHP', cadence: 'yearly', status: 'active', reminder_enabled: true, notes: '' },
    { id: 'demo-6', name: 'YouTube Premium', amount: 159, category: 'Entertainment', billing_date: addDays(date, 6), currency: 'PHP', cadence: 'monthly', status: 'paused', reminder_enabled: false, notes: '' },
  ];
  Object.assign(state, { view: 'overview', filter: 'all', search: '', loading: false, error: '' });
  render();
}

async function handleAuth(event, session) {
  if (state.demo) return;
  if (event === 'PASSWORD_RECOVERY') state.recovering = true;
  if (!session) {
    ++loadVersion;
    Object.assign(state, { user: null, profile: null, subscriptions: [], adminUsers: [], adminLoading: false, adminError: '', adminSearch: '', view: 'overview', pendingEmail: '', loading: false, error: '' });
    closeDialog();
    render();
    return;
  }
  const previousEmail = state.user?.email;
  const previousPendingEmail = state.pendingEmail;
  const changed = state.user?.id !== session.user.id;
  if (state.pendingEmail && session.user.email?.toLowerCase() === state.pendingEmail.toLowerCase()) state.pendingEmail = '';
  state.authError = '';
  state.user = session.user;
  if (changed) {
    Object.assign(state, { profile: null, subscriptions: [], adminUsers: [], adminLoading: false, adminError: '', adminSearch: '', view: 'overview', pendingEmail: '', search: '', filter: 'all', loading: true, error: '' });
    render();
    await loadData();
  } else if (previousEmail !== state.user.email || previousPendingEmail !== state.pendingEmail) render();
  if (state.recovering) { recoveryDialog(); state.recovering = false; }
}

async function signInWithGoogle(button) {
  const label = button.innerHTML;
  const errorEl = document.querySelector('#google-auth-error');
  state.authError = '';
  errorEl.textContent = '';
  document.querySelector('#auth-error').textContent = '';
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.querySelector('span').textContent = 'Opening Google…';
  try {
    if (!client) throw new Error('Account connection is awaiting setup.');
    // Supabase handles the browser redirect and the returned session. Request only
    // the provider's default sign-in scopes, without Gmail access or send consent.
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/`, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
  } catch {
    errorEl.textContent = client
      ? 'Couldn’t open Google sign-in. Please try again or sign in with email.'
      : 'Google sign-in will be available after account setup. You can explore the demo now.';
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.innerHTML = label;
    }
  }
}

async function submitAuth(form) {
  if (!client) throw new Error(configurationError || 'Accounts aren’t connected yet. Please finish setup, or explore the demo.');
  const fields = new FormData(form);
  const email = String(fields.get('email') || '').trim();
  const password = String(fields.get('password') || '');
  if (state.authMode === 'reset') {
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` });
    if (error) throw error;
    toast('If this email has an account, a password reset link is on its way.');
    return;
  }
  if (state.authMode === 'signup') {
    const fullName = String(fields.get('full_name') || '').trim();
    if (!fullName) throw new Error('Please enter your name.');
    const { data, error } = await client.auth.signUp({ email, password, options: {
      emailRedirectTo: `${location.origin}/`,
      data: { full_name: fullName, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila', email_reminders: fields.has('email_reminders') },
    } });
    if (error) {
      if (/already registered|already exists/i.test(error.message || '')) {
        throw new Error('We couldn’t create a new account with that email. If you originally used Google, choose “Continue with Google.” Otherwise, sign in or use “Forgot password?”.');
      }
      throw error;
    }
    if (!data.session && data.user?.identities?.length === 0) {
      state.authMode = 'login';
      renderAuth('We couldn’t create a new account with that email. If you originally used Google, choose “Continue with Google.” Otherwise, sign in or use “Forgot password?”.');
      return;
    }
    if (!data.session) {
      state.authMode = 'login';
      renderAuth('Your account was created. Check your inbox and spam folder for the confirmation link, then sign in.');
    }
  } else {
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }
}

async function saveSubscription(form) {
  ++loadVersion;
  const fields = new FormData(form);
  const id = form.dataset.id;
  const record = Object.fromEntries(['name', 'currency', 'cadence', 'billing_date', 'category', 'status', 'notes'].map((key) => [key, String(fields.get(key)).trim()]));
  record.amount = Number(fields.get('amount'));
  record.reminder_enabled = fields.has('reminder_enabled');
  if (!record.name) throw new Error('Please enter a subscription name.');
  if (!Number.isFinite(record.amount) || record.amount < 0) throw new Error('Enter a valid amount.');
  parseDate(record.billing_date);
  if (state.demo) {
    if (id) state.subscriptions = state.subscriptions.map((item) => item.id === id ? { ...item, ...record } : item);
    else state.subscriptions.unshift({ ...record, id: crypto.randomUUID() });
  } else {
    const query = id
      ? client.from('subscriptions').update(record).eq('id', id).eq('user_id', state.user.id)
      : client.from('subscriptions').insert({ ...record, user_id: state.user.id });
    const { data, error } = await query.select().single();
    if (error) throw error;
    if (id) state.subscriptions = state.subscriptions.map((item) => item.id === id ? data : item);
    else state.subscriptions.unshift(data);
  }
  closeDialog();
  render();
  toast(state.demo ? 'Updated in this demo. Sign in to save across devices.' : id ? 'Subscription updated.' : 'Subscription added. A little more organized.');
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action="toggle-password"]');
  if (!button) return;
  const input = button.closest('.password-field')?.querySelector('input');
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
  const visible = input.type === 'text';
  button.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
  button.innerHTML = icon(visible ? 'eyeOff' : 'eye');
});

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  event.preventDefault();
  const action = button.dataset.action;
  if (action === 'toggle-theme') {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    try { localStorage.setItem('subtrack-theme', state.theme); } catch { /* Theme remains active for this page view. */ }
    const userId = state.user?.id;
    const syncTheme = !state.demo && userId && state.profile && Object.hasOwn(state.profile, 'theme');
    if (syncTheme) {
      const selectedTheme = state.theme;
      state.profile.theme = selectedTheme;
      try {
        const { error } = await client.from('profiles').update({ theme: selectedTheme }).eq('id', userId);
        if (error) toast('Theme changed here, but could not sync to your other devices.', true);
      } catch { toast('Theme changed here, but could not sync to your other devices.', true); }
    }
    const dark = state.theme === 'dark';
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} mode`);
    button.innerHTML = `${icon(dark ? 'sun' : 'moon')}<span>${dark ? 'Light mode' : 'Dark mode'}</span><span class="theme-switch" aria-hidden="true"><span></span></span>`;
    return;
  }
  if (action === 'toggle-menu') { setMobileMenu(!document.querySelector('.app-shell')?.classList.contains('menu-open')); return; }
  if (action === 'close-menu') { setMobileMenu(false, true); return; }
  if (action === 'auth-resend-confirmation') {
    const form = document.querySelector('#auth-form');
    const email = String(form?.elements.email?.value || '').trim();
    const errorEl = form?.querySelector('#auth-error');
    if (!email) {
      if (errorEl) errorEl.textContent = 'Enter your email address above first.';
      return;
    }
    button.disabled = true;
    const label = button.textContent;
    button.textContent = 'Sending…';
    if (errorEl) errorEl.textContent = '';
    try {
      const { error } = await client.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: `${location.origin}/` },
      });
      if (error) throw error;
      toast('If a pending account uses that email, a confirmation email is on its way.');
    } catch (error) {
      if (errorEl) errorEl.textContent = error.message || 'Could not resend the confirmation email. Please try again.';
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
    return;
  }
  if (action.startsWith('auth-')) { state.authMode = action.slice(5); state.authError = ''; renderAuth(); return; }
  if (action === 'google-login') { await signInWithGoogle(button); return; }
  if (action.startsWith('view-')) {
    const targetView = action.slice(5);
    if (targetView === 'admin' && !isSuperAdmin()) return;
    const menuWasOpen = document.querySelector('.app-shell')?.classList.contains('menu-open');
    setMobileMenu(false); state.view = targetView; state.filter = 'all'; state.search = ''; render();
    if (menuWasOpen) document.querySelector('#main-content')?.focus();
    if (targetView === 'admin') await loadAdminUsers();
    return;
  }
  if (action.startsWith('filter-')) { state.filter = action.slice(7); refreshContent(); return; }
  if (action === 'demo') { enterDemo(); return; }
  if (action === 'close-dialog') { closeDialog(); return; }
  if (action === 'add') { subscriptionDialog(); return; }
  if (action === 'edit') { subscriptionDialog(button.dataset.id); return; }
  if (action === 'delete') { deleteDialog(button.dataset.id); return; }
  if (action === 'admin-refresh') { await loadAdminUsers(); return; }
  if (action === 'admin-reset') {
    if (!isSuperAdmin()) return;
    adminResetDialog(state.adminUsers.find((user) => user.id === button.dataset.userId));
    return;
  }
  if (action === 'retry') { state.loading = true; state.error = ''; render(); await loadData(); return; }
  if (action === 'logout' || action === 'leave-demo') {
    setMobileMenu(false);
    if (state.demo) {
      state.demo = false;
      state.user = null;
      state.profile = null;
      state.subscriptions = [];
      state.adminUsers = [];
      state.adminError = '';
      state.adminSearch = '';
      state.authMode = 'login';
      renderAuth();
      if (client) {
        const { data } = await client.auth.getSession();
        if (data.session) await handleAuth('SIGNED_IN', data.session);
      }
    } else {
      button.disabled = true;
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) { toast('Couldn’t sign out. Please try again.', true); button.disabled = false; }
    }
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.querySelector('.app-shell.menu-open')) setMobileMenu(false, true);
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 650 && document.querySelector('.app-shell.menu-open')) setMobileMenu(false);
});

function updateSubscriptionSearch(input) {
  if (!input.matches('[data-subscription-search]')) return;
  state.search = input.value;
  document.querySelectorAll('[data-subscription-search]').forEach((input) => {
    if (input !== document.activeElement) input.value = state.search;
  });
  const list = document.querySelector('#subscription-list');
  if (list) list.innerHTML = subscriptionList();
}

for (const eventName of ['input', 'search', 'change']) {
  document.addEventListener(eventName, (event) => updateSubscriptionSearch(event.target));
}

document.addEventListener('input', (event) => {
  if (!event.target.matches('[data-admin-search]')) return;
  state.adminSearch = event.target.value;
  const search = state.adminSearch.trim().toLowerCase();
  const users = state.adminUsers.filter((user) => !search || `${user.fullName} ${user.email}`.toLowerCase().includes(search));
  const list = document.querySelector('#admin-user-list');
  if (list) list.innerHTML = adminUserRows(users);
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!['auth-form', 'subscription-form', 'settings-form', 'delete-form', 'recovery-form', 'admin-reset-form'].includes(form.id)) return;
  event.preventDefault();
  const button = form.querySelector('[type="submit"]');
  const label = button.textContent;
  const errorEl = form.querySelector('.form-error');
  errorEl.textContent = '';
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    if (form.id === 'auth-form') await submitAuth(form);
    if (form.id === 'subscription-form') await saveSubscription(form);
    if (form.id === 'settings-form') {
      const fields = new FormData(form);
      const email = String(fields.get('email') || state.pendingEmail || state.user.email).trim();
      const emailChanged = !state.pendingEmail && email.toLowerCase() !== state.user.email.toLowerCase();
      const updates = { full_name: String(fields.get('full_name') || '').trim(), timezone: fields.get('timezone'), email_reminders: fields.has('email_reminders') };
      if (!updates.full_name) throw new Error('Please enter your name.');
      if (!email || form.elements.email?.validity.typeMismatch) throw new Error('Enter a valid email address.');
      if (!state.demo) {
        const { data, error } = await client.from('profiles').update(updates).eq('id', state.user.id).select().single();
        if (error) throw error;
        state.profile = data;
      } else Object.assign(state.profile, updates);
      if (emailChanged) {
        if (state.demo) throw new Error('Sign in to change the reminder email address.');
        const { data, error } = await client.auth.updateUser({ email });
        if (error) throw new Error(`Preferences saved, but the email change failed: ${error.message}`);
        if (data?.user?.email) state.user = data.user;
        state.pendingEmail = state.user.email?.toLowerCase() === email.toLowerCase() ? '' : email;
      }
      render();
      toast(emailChanged && state.pendingEmail
        ? `Preferences saved. Confirm the change from ${state.pendingEmail}; reminders will keep going to ${state.user.email} until then.`
        : emailChanged ? 'Preferences saved and your email address was updated.' : state.demo ? 'Demo preferences updated. No emails will be sent.' : 'Your preferences are saved.');
    }
    if (form.id === 'delete-form') {
      if (!state.demo) {
        const { data, error } = await client.from('subscriptions').delete().eq('id', form.dataset.id).eq('user_id', state.user.id).select('id').single();
        if (error || !data) throw error || new Error('Subscription not found. Refresh and try again.');
      }
      state.subscriptions = state.subscriptions.filter((item) => item.id !== form.dataset.id);
      closeDialog(); render(); toast('Removed from your tracker.');
    }
    if (form.id === 'recovery-form') {
      const { error } = await client.auth.updateUser({ password: new FormData(form).get('password') });
      if (error) throw error;
      closeDialog(); toast('Your password has been updated.');
    }
    if (form.id === 'admin-reset-form') {
      if (!isSuperAdmin()) throw new Error('You are not authorized to reset user data.');
      const fields = new FormData(form);
      if (fields.get('confirmation') !== 'RESET') throw new Error('Type RESET exactly to confirm.');
      const target = state.adminUsers.find((user) => user.id === form.dataset.userId);
      if (!target) throw new Error('Choose a user account and try again.');
      const result = await requestAdminUsers('POST', { userId: target.id });
      closeDialog();
      toast(`App data reset for ${target.email}. ${result.subscriptionsRemoved} subscriptions removed.`);
      await loadAdminUsers();
    }
  } catch (error) {
    errorEl.textContent = error.message || 'Something went wrong. Please try again.';
  } finally {
    if (button.isConnected) { button.disabled = false; button.textContent = label; }
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !document.querySelector('#app-dialog')) loadData();
});
window.addEventListener('online', () => loadData());
setInterval(() => {
  if (!document.hidden && !document.querySelector('#app-dialog')) loadData();
}, 60000);

if (client) {
  // Leave the auth callback synchronous; Supabase calls must happen outside it.
  client.auth.onAuthStateChange((event, session) => setTimeout(() => handleAuth(event, session).catch(() => toast('Couldn’t open your account. Refresh and try again.', true)), 0));
} else { state.loading = false; renderAuth(); }
