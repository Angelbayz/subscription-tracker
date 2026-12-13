import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { JSDOM } from 'jsdom';

test('frontend signup, saved-account flows, profile, and appearance settings', async (t) => {
  const dom = new JSDOM('<div id="app"></div><div id="toast"></div>', { url: 'http://127.0.0.1:5173/' });
  const globals = ['window', 'document', 'location', 'FormData', 'localStorage'];
  const originals = new Map(globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of globals) Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true, writable: true });
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new dom.window.Event('close')); };
  let callback;
  let session = null;
  const calls = {};
  const alice = { id: 'alice', email: 'alice@example.com' };
  const bob = { id: 'bob', email: 'bob@example.com' };
  const records = { profiles: [
    { id: 'alice', full_name: 'Alice', timezone: 'Asia/Manila', email_reminders: true, theme: null },
    { id: 'bob', full_name: 'Bob', timezone: 'Asia/Manila', email_reminders: false, theme: null },
  ], subscriptions: [] };
  function query(table) {
    let operation = 'select';
    let payload;
    const filters = [];
    const execute = async () => {
      const own = (row) => table === 'profiles' ? row.id === session?.user.id : row.user_id === session?.user.id;
      const matches = (row) => own(row) && filters.every(([key, value]) => row[key] === value);
      let data = records[table].filter(matches);
      if (operation === 'insert') {
        data = [{ ...payload, id: crypto.randomUUID(), created_at: new Date().toISOString() }];
        records[table].push(data[0]);
      }
      if (operation === 'update') data.forEach((row) => Object.assign(row, payload));
      if (operation === 'delete') records[table] = records[table].filter((row) => !matches(row));
      return { data: structuredClone(data), error: null };
    };
    const builder = {
      select() { return this; }, eq(key, value) { filters.push([key, value]); return this; },
      order() { return this; }, range() { return this; },
      insert(value) { operation = 'insert'; payload = value; return this; },
      update(value) { operation = 'update'; payload = value; return this; },
      delete() { operation = 'delete'; return this; },
      async single() { const result = await execute(); return result.data.length === 1 ? { data: result.data[0], error: null } : { data: null, error: { message: 'Row not found' } }; },
      then(resolve, reject) { return execute().then(resolve, reject); },
    };
    return builder;
  }
  globalThis.__subtrackTestClient = {
    from: query,
    auth: {
      onAuthStateChange(fn) { callback = fn; fn('INITIAL_SESSION', null); },
      async signUp(args) { calls.signup = args; return { data: { session: null }, error: null }; },
      async signInWithPassword(args) {
        calls.signin = args;
        session = { user: args.email === alice.email ? alice : bob };
        callback('SIGNED_IN', session);
        return { data: { session }, error: null };
      },
      async signOut() { session = null; callback('SIGNED_OUT', null); return { error: null }; },
      async getSession() { return { data: { session } }; },
      async resetPasswordForEmail(email, options) { calls.reset = { email, options }; return { error: null }; },
      async updateUser(args) {
        if (args.email) { calls.email = args.email; return { data: { user: session.user }, error: null }; }
        calls.password = args.password;
        return { error: null };
      },
    },
  };
  const intervals = [];
  const originalSetInterval = globalThis.setInterval;
  globalThis.setInterval = (...args) => { const handle = originalSetInterval(...args); intervals.push(handle); return handle; };
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null },
    plugins: [{ name: 'test-client', enforce: 'pre', resolveId(source, importer) { if (source.endsWith('client.js') && importer?.replaceAll('\\', '/').endsWith('/src/main.js')) return '\0test-client'; }, load(id) { if (id === '\0test-client' || id.replaceAll('\\', '/').endsWith('/src/client.js')) return 'export const client = globalThis.__subtrackTestClient; export const configurationError = "";'; } }],
  });
  const $ = (selector) => document.querySelector(selector);
  const click = (selector) => { assert.ok($(selector), `Missing element: ${selector}`); $(selector).click(); };
  const fill = (selector, values) => { for (const [name, value] of Object.entries(values)) $(selector).elements.namedItem(name).value = value; };
  const submit = (selector) => $(selector).dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  const until = async (predicate) => {
    for (let i = 0; i < 300; i++) { if (predicate()) return; await new Promise((resolve) => setTimeout(resolve, 5)); }
    assert.fail(`The UI did not reach the expected state. ${document.querySelector('.form-error')?.textContent || ''}`);
  };
  async function signIn(email) {
    fill('#auth-form', { email, password: 'Test-password-123' });
    submit('#auth-form');
    await until(() => $('.app-shell') && !$('.loading-state'));
  }
  try {
    await server.ssrLoadModule('/src/main.js');
    await until(() => $('#auth-form'));
    await t.test('sign-in no longer offers demo access', async () => {
      assert.equal($('[data-action="demo"]'), null);
      assert.doesNotMatch($('.auth-form-wrap').textContent, /Explore the demo/i);
    });
    await t.test('signup collects email and sends the chosen reminder preference', async () => {
      click('[data-action="auth-signup"]');
      assert.equal($('#auth-form').elements.email.type, 'email');
      fill('#auth-form', { full_name: 'Alice Example', email: 'alice@example.com', password: 'Test-password-123' });
      $('#auth-form').elements.email_reminders.checked = false;
      submit('#auth-form');
      await until(() => calls.signup);
      assert.equal(calls.signup.email, 'alice@example.com');
      assert.equal(calls.signup.options.data.full_name, 'Alice Example');
      assert.equal(calls.signup.options.data.email_reminders, false);
      await until(() => document.querySelector('#toast').textContent.includes('confirm your account'));
    });

    await t.test('password reset points back to the website', async () => {
      click('[data-action="auth-reset"]');
      fill('#auth-form', { email: alice.email });
      submit('#auth-form');
      await until(() => calls.reset);
      assert.equal(calls.reset.options.redirectTo, 'http://127.0.0.1:5173/');
      click('[data-action="auth-login"]');
    });

    await t.test('signed-in subscriptions are saved through the backend and account lists stay separate', async () => {
      await signIn(alice.email);
      assert.equal($('.page-footer'), null);
      assert.equal($('.sidebar-note'), null);
      assert.equal($('.mobile-back-button'), null);
      assert.doesNotMatch($('.topbar').textContent, /Overview/);
      assert.ok($('#topbar-search'));
      assert.ok($('.notification-button'));
      click('[data-action="view-profile"]');
      assert.match($('#main-content').textContent, /Alice/);
      assert.match($('#main-content').textContent, /alice@example\.com/);
      assert.match($('#main-content').textContent, /Asia\/Manila/);
      assert.equal($('#main-content').querySelector('[name="email"]'), null, 'Profile email should be display-only');
      click('[data-action="view-settings"]');
      assert.equal($('#settings-form').elements.email.readOnly, false, 'Email editing belongs in account settings');
      click('[data-action="view-profile"]');
      click('[data-action="toggle-theme"]');
      assert.equal(document.documentElement.dataset.theme, 'dark');
      assert.equal(localStorage.getItem('subtrack-theme'), 'dark');
      await until(() => records.profiles[0].theme === 'dark');
      assert.equal(records.profiles[0].theme, 'dark', 'Theme should sync to the signed-in profile');
      assert.equal($('[data-action="toggle-theme"]').getAttribute('aria-pressed'), 'true');
      click('[data-action="view-overview"]');
      assert.match($('#main-content').textContent, /Track, Manage, and Save Your Monthly Allowance/);
      assert.equal(document.documentElement.dataset.theme, 'dark', 'Theme should survive screen navigation');
      click('[data-action="toggle-theme"]');
      assert.equal(document.documentElement.dataset.theme, 'light');
      assert.equal(localStorage.getItem('subtrack-theme'), 'light');
      await until(() => records.profiles[0].theme === 'light');
      assert.equal(records.profiles[0].theme, 'light');
      click('[data-action="add"]');
      fill('#subscription-form', { name: 'Cloud music', amount: '149', billing_date: '2027-01-09', category: 'Entertainment' });
      submit('#subscription-form');
      await until(() => !$('#app-dialog'));
      assert.equal(records.subscriptions.length, 1);
      assert.equal(records.subscriptions[0].user_id, 'alice');
      const topSearch = $('#topbar-search');
      topSearch.value = 'Cloud music';
      topSearch.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      topSearch.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assert.match($('#subscription-list').textContent, /Cloud music/);
      click('[data-action="view-overview"]');
      click('[data-action="logout"]');
      await until(() => $('#auth-form'));
      await signIn(bob.email);
      assert.doesNotMatch($('#subscription-list').textContent, /Cloud music/);
      click('[data-action="logout"]');
      await until(() => $('#auth-form'));
      await signIn(alice.email);
      assert.match($('#subscription-list').textContent, /Cloud music/);
    });

    await t.test('settings save reminder preferences and recovery updates the password', async () => {
      click('[data-action="view-settings"]');
      $('#settings-form').elements.email_reminders.checked = false;
      fill('#settings-form', { email: 'alice.new@example.com', timezone: 'America/New_York' });
      submit('#settings-form');
      await until(() => records.profiles[0].timezone === 'America/New_York');
      assert.equal(records.profiles[0].email_reminders, false);
      await until(() => calls.email === 'alice.new@example.com');
      assert.match($('#settings-form').textContent, /Confirm the email change/);
      assert.equal($('#settings-form').elements.email.disabled, true);
      assert.equal($('#settings-form').elements.email.value, 'alice.new@example.com');
      session = { user: { ...session.user, email: 'alice.new@example.com' } };
      callback('USER_UPDATED', session);
      await until(() => $('#settings-form').elements.email.value === 'alice.new@example.com' && !$('#settings-form').elements.email.disabled);
      callback('PASSWORD_RECOVERY', session);
      await until(() => $('#recovery-form'));
      fill('#recovery-form', { password: 'A-new-password-123' });
      submit('#recovery-form');
      await until(() => !$('#app-dialog'));
      assert.equal(calls.password, 'A-new-password-123');
      click('[data-action="logout"]');
      await until(() => $('#auth-form'));
    });

  } finally {
    await server.close();
    intervals.forEach(clearInterval);
    globalThis.setInterval = originalSetInterval;
    dom.window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    delete globalThis.__subtrackTestClient;
  }
});
