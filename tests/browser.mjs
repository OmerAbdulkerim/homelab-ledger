import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';

const origin = process.argv[2],
  proof = process.env.HOMELAB_API_TEST_RUN;
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(/^[a-f0-9]{32}$/.test(proof ?? ''), 'Invalid test run ID.');
const header = 'X-Homelab-Test-Run';
const probe = await fetch(origin + '/openapi.json', {
  redirect: 'error',
  headers: { [header]: proof },
});
assert.ok(probe.headers.get(header) === proof, 'Test server proof mismatch.');
assert.equal(probe.status, 200);
await probe.json();
let live = false;
const browser = await chromium.launch();
const errors = [],
  cleanup = new Set();
const suffix = Date.now(),
  name = 'Browser ' + suffix;
async function tab(width) {
  const page = await browser.newPage({ viewport: { width, height: 850 } });
  page.setDefaultTimeout(7000);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => {
    const req = route.request();
    if (new URL(req.url()).origin !== origin) return route.abort();
    if (
      !live &&
      new URL(req.url()).pathname === '/api/applications/1/release'
    ) {
      return route.fulfill({
        status: 502,
        headers: { [header]: proof },
        json: { state: 'unavailable', message: 'GitHub unavailable' },
      });
    }
    return route.continue({ headers: { ...req.headers(), [header]: proof } });
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin !== origin) return;
    if (response.headers()[header.toLowerCase()] !== proof)
      errors.push('Isolation proof missing on ' + url.pathname);
    if (response.status() === 201 && response.headers().location)
      cleanup.add(response.headers().location);
    if (response.status() === 200 && response.request().method() === 'DELETE')
      cleanup.delete(url.pathname);
  });
  return page;
}
const field = (page, key) => page.locator('form [name="' + key + '"]');
const action = (page, key) =>
  page.locator('[data-action="' + key + '"]:visible').first();
async function fill(page, values) {
  for (const [key, value] of Object.entries(values)) {
    const input = field(page, key);
    if ((await input.evaluate((e) => e.tagName)) === 'SELECT')
      await input.selectOption(String(value));
    else await input.fill(String(value));
  }
}
async function submit(page) {
  await page.locator('form [type=submit]').click();
}
async function login(
  page,
  role = 'admin',
  email = role + '@homelab.example',
  password = 'ledger-' + role,
) {
  await page.goto(origin + '/#/login');
  await fill(page, { email, password });
  await submit(page);
  await expect(page.locator('h1')).toHaveText('Overview');
}
async function create(page, entity, values) {
  await page.goto(origin + '/#/' + entity + '/new');
  await fill(page, values);
  await submit(page);
  await expect(page).toHaveURL(new RegExp('/' + entity + '/[0-9]+$'));
  return page.url().split('/').pop();
}
async function edit(page, entity, id, values) {
  await page.goto(origin + '/#/' + entity + '/' + id + '/edit');
  await fill(page, values);
  await submit(page);
  await expect(page).toHaveURL(origin + '/#/' + entity + '/' + id);
}
async function remove(page, entity, id) {
  await page.goto(origin + '/#/' + entity + '/' + id);
  await action(page, 'delete').click();
  await expect(action(page, 'cancel-delete')).toBeFocused();
  if (entity === 'users')
    await page.locator('dialog input').fill('ledger-admin');
  await action(page, 'confirm-delete').click();
  await expect(page).toHaveURL(origin + '/#/' + entity);
}
const admin = await tab(1360),
  regular = await tab(390);
async function adminApi(path, method = 'GET', options = {}) {
  const token = await admin.evaluate(() =>
    sessionStorage.getItem('ledger.session'),
  );
  const r = await fetch(origin + path, {
    method,
    redirect: 'error',
    ...options,
    headers: {
      [header]: proof,
      Authorization: 'Bearer ' + token,
      ...options.headers,
    },
  });
  assert.ok(r.headers.get(header) === proof, 'Test server proof mismatch.');
  assert.ok(r.ok, method + ' ' + path + ' ' + r.status);
  return r.json();
}
try {
  await admin.goto(origin + '/tests/templates.html');
  await expect(admin.locator('#results')).toContainText('PASS');
  await login(admin);
  const loadedFonts = await admin.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts)
      .filter((font) => font.status === 'loaded')
      .map((font) => font.family);
  });
  for (const family of ['Cal Sans', 'Inter', 'JetBrains Mono', 'Ledger Zero'])
    assert.ok(loadedFonts.includes(family), family + ' was not loaded.');
  assert.deepEqual(
    (await adminApi('/api/users')).map((row) => row.email),
    ['admin@homelab.example', 'user@homelab.example'],
  );
  await admin.goto(origin + '/#/servers//edit');
  await expect(admin.locator('.error-page')).toBeVisible();
  await expect(admin.locator('form[data-form=record]')).toHaveCount(0);
  const host = await create(admin, 'servers', {
    name,
    hostname: 'browser.test',
    purpose: 'Browser test',
    cpu_cores: 4,
    ram_mib: 4096,
  });
  await admin.reload();
  await expect(admin.locator('.record-heading h2')).toHaveText(name);
  await expect(admin.locator('.record-detail')).toContainText('4096 MiB');
  await login(regular, 'user');
  const readerToken = await regular.evaluate(() =>
    sessionStorage.getItem('ledger.session'),
  );
  await regular.goto(origin + '/#/servers/' + host);
  await expect(regular.locator('.record-heading h2')).toHaveText(name);
  await expect(regular.locator('[data-action=delete]')).toHaveCount(0);
  const denied = await regular.evaluate(
    async (id) =>
      (
        await fetch('/api/servers/' + id, {
          method: 'DELETE',
          headers: {
            Authorization: 'Bearer ' + sessionStorage.getItem('ledger.session'),
            'X-Record-Version': '1',
          },
        })
      ).status,
    host,
  );
  assert.equal(denied, 403);
  assert.equal((await adminApi('/api/servers/' + host)).name, name);
  await regular.locator('.back-to-list').click();
  await expect(regular.locator('.record-index')).toBeVisible();
  await regular.keyboard.press('Tab');
  await regular.locator('.skip-link').focus();
  await regular.keyboard.press('Enter');
  await expect(regular.locator('#main')).toBeFocused();
  console.log(
    'PASS: templates, persistent server creation, mobile read, forbidden write and keyboard navigation.',
  );
  await edit(admin, 'servers', host, { purpose: 'Edited', ram_mib: '' });
  assert.equal((await adminApi('/api/servers/' + host)).ram_mib, null);
  const app = await create(admin, 'applications', {
    name,
    description: 'Connected app',
  });
  await edit(admin, 'applications', app, {
    description: 'Changed description',
  });
  const deployment = await create(admin, 'deployments', {
    server_id: host,
    application_id: app,
    label: 'stage-' + suffix,
    status: 'running',
    installed_version: 'v1',
  });
  await edit(admin, 'deployments', deployment, { installed_version: 'v2' });
  await admin.locator('input[type=search]').fill('stage-' + suffix);
  await expect(admin.locator('.record-row')).toHaveCount(1);
  await action(admin, 'delete').click();
  const identity = admin.locator('dialog [data-record-name]');
  await expect(identity).toHaveText(name + ' · ' + name + ' · stage-' + suffix);
  await action(admin, 'cancel-delete').click();
  await admin.locator('[data-tab=maintenance]').click();
  assert.equal(
    await admin
      .locator('.detail-tabs')
      .evaluate(
        (tabs) => getComputedStyle(tabs, '::before').transitionDuration,
      ),
    '0.18s',
  );
  await admin.locator('[data-detail-panel=maintenance] .button').click();
  await expect(field(admin, 'target')).toHaveValue('deployment:' + deployment);
  await admin.locator('[data-cancel]').click();
  await expect(admin).toHaveURL(origin + '/#/deployments/' + deployment);
  await expect(admin.locator('[data-detail-panel=maintenance]')).toBeVisible();
  await admin.locator('.section-nav a[href="#/servers/' + host + '"]').click();
  await expect(admin.locator('.record-heading h2')).toHaveText(name);
  await expect(admin.locator('.specifications')).toBeVisible();
  const desktop = admin.viewportSize();
  await admin.setViewportSize({ ...desktop, height: 560 });
  await admin.evaluate(() => window.scrollTo(0, 220));
  const scrollPosition = await admin.evaluate(() => window.scrollY);
  assert.ok(scrollPosition > 0);
  await admin.locator('.section-nav a[href="#/overview"]').click();
  await expect(admin.locator('h1')).toHaveText('Overview');
  await admin.locator('.section-nav a[href="#/servers/' + host + '"]').click();
  await expect(admin.locator('.record-heading h2')).toHaveText(name);
  assert.equal(await admin.evaluate(() => window.scrollY), scrollPosition);
  await admin.setViewportSize(desktop);
  await admin.keyboard.press('Control+k');
  const search = admin.locator('.search-dialog input');
  await expect(search).toBeFocused();
  await expect(admin.locator('.search-dialog')).toHaveCSS(
    'animation-name',
    'none',
  );
  await search.fill('stage-' + suffix);
  await search.press('ArrowDown');
  await admin.keyboard.press('Enter');
  await expect(admin).toHaveURL(origin + '/#/deployments/' + deployment);
  await regular.keyboard.press('Meta+k');
  await expect(regular.locator('.search-dialog')).toBeVisible();
  await expect(
    regular.locator('.search-dialog a[href^="#/users/"]'),
  ).toHaveCount(0);
  await regular.keyboard.press('Escape');
  await expect(regular.locator('.search-dialog')).toHaveCount(0);
  console.log(
    'PASS: return to selected server, prefilled deployment task and scoped keyboard search.',
  );
  const account = await create(admin, 'users', {
    name,
    email: 'browser' + suffix + '@example.test',
    password: 'temporary-test',
    current_password: 'ledger-admin',
  });
  await edit(admin, 'users', account, { name: 'Edited user' });
  const task = await create(admin, 'maintenance', {
    title: name + ' ' + 'x'.repeat(120),
    target: 'deployment:' + deployment,
    assigned_user_id: '2',
  });
  for (const page of [admin, regular]) {
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(origin + '/#/overview');
    if (page === regular) await action(page, 'refresh').click();
    await expect(
      page.locator('.task-title').filter({ hasText: 'x'.repeat(120) }),
    ).toBeVisible();
    await expect(page.locator('[data-add-server]')).toHaveCount(
      page === admin ? 1 : 0,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      'Overview overflow at 320px',
    );
    await page.setViewportSize(viewport);
  }
  await edit(admin, 'maintenance', task, { title: name + ' edited' });
  await action(regular, 'refresh').click();
  await regular.goto(origin + '/#/overview');
  await expect(regular.locator('[data-maintenance] h2')).toHaveText(
    'My maintenance',
  );
  await expect(
    regular.locator('.task-title').filter({ hasText: name + ' edited' }),
  ).toBeVisible();
  await edit(regular, 'maintenance', task, {
    status: 'completed',
    outcome: 'Checked',
  });
  await expect(regular.locator('[data-completed]')).toBeVisible();
  await expect(regular.locator('.status-completed .icon')).toBeVisible();
  await regular.locator('.section-menu').click();
  await expect(regular.locator('.section-nav [aria-current]')).toBeInViewport({
    ratio: 1,
  });
  await regular.keyboard.press('Escape');
  await regular.locator('.back-to-list').click();
  await regular.emulateMedia({ reducedMotion: 'reduce' });
  for (const scope of ['mine', 'overdue', 'completed', 'all']) {
    const button = regular.locator('[data-scope=' + scope + ']');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(
      regular.locator('.record-row[href="#/maintenance/' + task + '"]'),
    ).toHaveCount(scope === 'overdue' ? 0 : 1);
    assert.equal(
      await button.evaluate(
        (btn) =>
          getComputedStyle(btn.parentNode, '::before').transitionDuration,
      ),
      '0s',
    );
  }
  await regular.emulateMedia({ reducedMotion: 'no-preference' });
  await regular.goto(origin + '/#/maintenance/' + task + '/edit');
  await fill(regular, { title: 'Local draft' });
  await admin.reload();
  await expect(admin.locator('[data-completed]')).toBeVisible();
  await edit(admin, 'maintenance', task, {
    description: 'Changed by another editor',
  });
  await submit(regular);
  await expect(regular.locator('.conflict')).toBeVisible();
  await expect(field(regular, 'title')).toHaveValue('Local draft');
  await expect(field(regular, 'description')).toHaveValue(
    'Changed by another editor',
  );
  const conflict = await regular.locator('.conflict').elementHandle();
  await action(regular, 'refresh').click();
  await conflict.waitForElementState('hidden');
  await expect(regular.locator('.conflict')).toBeVisible();
  await expect(regular.locator('form [type=submit]')).toBeDisabled();
  await expect(field(regular, 'title')).toHaveValue('Local draft');
  await action(regular, 'review').click();
  await submit(regular);
  await expect(regular).toHaveURL(origin + '/#/maintenance/' + task);
  await regular.goto(origin + '/#/users');
  await expect(regular.locator('h1')).toHaveText('Access restricted');
  await regular.goBack();
  await expect(regular.locator('.record-heading h2')).toHaveText('Local draft');
  for (const width of [320, 390, 650, 1024]) {
    await regular.setViewportSize({ width, height: 800 });
    assert.ok(
      await regular.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      'Overflow at ' + width,
    );
  }
  await action(admin, 'delete').click();
  await action(admin, 'confirm-delete').click();
  await expect(admin.locator('#notice')).toContainText('Record changed');
  await expect(admin.locator('.record-heading h2')).toHaveText('Local draft');
  await remove(admin, 'maintenance', task);
  const temporary = await tab(650);
  await temporary.goto(origin + '/#/login');
  await fill(temporary, {
    email: 'browser' + suffix + '@example.test',
    password: 'temporary-test',
  });
  await submit(temporary);
  await expect(temporary.locator('h1')).toHaveText(
    'Change your temporary password',
  );
  await expect(temporary.locator('.section-nav')).toHaveCount(0);
  await fill(temporary, {
    current_password: 'temporary-test',
    password: 'permanent-test',
    confirm_password: 'permanent-test',
  });
  await submit(temporary);
  await expect(temporary.locator('[data-form=login]')).toBeVisible();
  await login(
    temporary,
    'user',
    'browser' + suffix + '@example.test',
    'permanent-test',
  );
  // A protected response still expires the session after leaving its panel.
  let finishLookup;
  const pending = new Promise((resolve) => {
    finishLookup = resolve;
  });
  await temporary.route(
    origin + '/api/applications/1/release',
    async (route) => {
      await pending;
      await route.fulfill({
        status: 401,
        headers: { [header]: proof },
        json: { error: 'Session expired' },
      });
    },
  );
  const lookup = temporary.waitForRequest(
    origin + '/api/applications/1/release',
  );
  await temporary.goto(origin + '/#/deployments/1');
  await lookup;
  await temporary.locator('.brand').click();
  await expect(temporary.locator('h1')).toHaveText('Overview');
  finishLookup();
  await expect(temporary.locator('[data-form=login]')).toBeVisible();
  await admin.reload();
  await expect(admin.locator('h1')).toHaveText('Maintenance');
  await remove(admin, 'users', account);
  await remove(admin, 'deployments', deployment);
  await remove(admin, 'applications', app);
  console.log(
    'PASS: browser CRUD across five entities, assignments, conflicts, mobile layout and role navigation.',
  );
  await remove(admin, 'servers', host);
  // An expired tab must reauthenticate, without leaking a draft into another account.
  await regular.clock.install();
  await regular.goto(origin + '/#/maintenance/new');
  await fill(regular, { title: 'Recoverable draft', target: 'server:1' });
  await regular.clock.fastForward(56 * 60 * 1000);
  await expect(regular.locator('[data-expiring]')).toBeVisible();
  await regular.clock.fastForward(5 * 60 * 1000);
  await expect(regular.locator('[data-form=login]')).toBeVisible();
  await regular.clock.setSystemTime(new Date());
  await fill(regular, {
    email: 'user@homelab.example',
    password: 'ledger-user',
  });
  await submit(regular);
  await expect(field(regular, 'title')).toHaveValue('Recoverable draft');
  await regular.context().setOffline(true);
  await action(regular, 'refresh').click();
  await expect(regular.locator('[data-offline]')).toBeVisible();
  await expect(regular.locator('form [type=submit]')).toBeDisabled();
  await regular.context().setOffline(false);
  await action(regular, 'refresh').click();
  await expect(regular.locator('[data-offline]')).toBeHidden();
  await expect(field(regular, 'title')).toHaveValue('Recoverable draft');
  await submit(regular);
  await expect(regular).toHaveURL(/maintenance\/\d+$/);
  const ownTask = regular.url().split('/').pop();
  assert.equal(
    (await adminApi('/api/maintenance-tasks/' + ownTask)).assigned_user_id,
    2,
  );
  await admin.reload();
  await expect(admin.locator('h1')).toHaveText('Servers');
  await remove(admin, 'maintenance', ownTask);
  await regular.goto(origin + '/#/maintenance/new');
  await fill(regular, { title: 'Private draft' });
  await regular.clock.fastForward(61 * 60 * 1000);
  await expect(regular.locator('[data-form=login]')).toBeVisible();
  await regular.clock.setSystemTime(new Date());
  await login(regular, 'admin');
  await regular.goto(origin + '/#/maintenance/new');
  await expect(field(regular, 'title')).toHaveValue('');
  await regular.locator('.account-menu summary').click();
  await action(regular, 'logout').click();
  await regular.goto(origin + '/#/register');
  const signup = {
    name: 'Test profile',
    email: 'new' + suffix + '@example.test',
    password: 'browser-password',
    confirm_password: 'browser-password',
  };
  await fill(regular, signup);
  const registered = regular.waitForResponse((r) =>
    r.url().endsWith('/api/auth/register'),
  );
  await submit(regular);
  const signedUp = (await (await registered).json()).user;
  const userPath = '/api/users/' + signedUp.id;
  cleanup.add(userPath);
  await expect(regular.locator('h1')).toHaveText('Overview');
  await regular.goto(origin + '/#/account');
  await fill(regular, {
    email: 'update' + suffix + '@example.test',
    current_password: 'incorrect',
  });
  await submit(regular);
  await expect(regular.locator('.form-error')).toContainText('incorrect');
  await fill(regular, { current_password: signup.password });
  await submit(regular);
  await expect(regular.locator('[data-form=login]')).toBeVisible();
  await login(
    regular,
    'user',
    'update' + suffix + '@example.test',
    signup.password,
  );
  await adminApi(userPath, 'DELETE', {
    headers: { 'X-Record-Version': '2', 'Content-Type': 'application/json' },
    body: JSON.stringify({ current_password: 'ledger-admin' }),
  });
  cleanup.delete(userPath);
  await action(regular, 'refresh').click();
  await expect(regular.locator('[data-form=login]')).toBeVisible();
  console.log(
    'PASS: expiry warning, same-user recovery, offline snapshot, self-assignment, registration, account confirmation and revoked 401.',
  );
  const docs = await tab(1280);
  await docs.goto(origin + '/docs');
  await expect(docs.locator('.opblock')).toHaveCount(32);
  await docs.locator('.auth-wrapper .authorize').click();
  await expect(docs.locator('.dialog-ux')).toContainText('bearerAuth');
  await docs.locator('.dialog-ux input').fill(readerToken);
  await docs.locator('.dialog-ux button.authorize').click();
  await docs.locator('.dialog-ux .btn-done').click();
  for (const [path, status] of [
    ['/api/servers', 200],
    ['/api/users', 403],
  ]) {
    const block = docs.locator(
      '.opblock-get:has(.opblock-summary-path[data-path="' + path + '"])',
    );
    await block.locator('.opblock-summary-control').click();
    await block.getByRole('button', { name: 'Try it out' }).click();
    const reply = docs.waitForResponse((r) => r.url() === origin + path);
    await block.getByRole('button', { name: 'Execute' }).click();
    const response = await reply;
    assert.equal(response.status(), status);
    assert.ok(
      (await response.request().headerValue('authorization')) ===
        'Bearer ' + readerToken,
      'Swagger must send the authorized reader session.',
    );
    const result = await response.json();
    if (status === 200) assert.ok(Array.isArray(result) && result.length > 0);
    else assert.equal(typeof result.error, 'string');
  }
  console.log(
    'PASS: Swagger displays 32 operations and executes allowed and forbidden reads with a bearer token.',
  );
  await admin.goto(origin + '/#/deployments/1');
  await expect(admin.locator('[data-upstream-result]')).toContainText(
    'GitHub unavailable',
  );
  await expect(admin.locator('.record-detail')).toContainText('v1.118.2');
  if (process.env.HOMELAB_LIVE_RELEASE === '1') {
    live = true;
    await action(admin, 'retry-upstream').click();
    const result = admin.locator('[data-upstream-result]');
    await expect(result).toContainText('Read release notes', {
      timeout: 15000,
    });
    await expect(result).toContainText('Installed');
    const tag = await result.locator('[data-latest] strong').innerText();
    console.log(
      'PASS: installed and retrieved release displayed. Upstream tag',
      tag,
    );
  }
  assert.deepEqual(errors, []);
} catch (error) {
  for (const page of [admin, regular]) {
    console.error(
      page.url(),
      (await page.locator('body').innerText()).slice(-280),
      errors,
    );
  }
  throw error;
} finally {
  try {
    for (const path of [...cleanup].reverse()) {
      const record = await adminApi(path);
      await adminApi(path, 'DELETE', {
        headers: {
          'X-Record-Version': String(record.row_version),
          'Content-Type': 'application/json',
        },
        body: path.startsWith('/api/users/')
          ? JSON.stringify({ current_password: 'ledger-admin' })
          : undefined,
      });
    }
  } finally {
    await browser.close();
  }
}
