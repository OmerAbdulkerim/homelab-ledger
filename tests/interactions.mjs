// Standalone UI checks. Only static GET requests can reach the loopback server.
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { seedData } from './fixtures.mjs';

const origin = process.argv[2] || 'http://127.0.0.1:8081';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch();
const errors = [];
async function workspace(role, data, intercept) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.setDefaultTimeout(5000);
  page.on('pageerror', (error) => errors.push(error.message));
  const user = data.users.find((row) => row.role === role);
  let releases = 0;
  await page.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    const path = url.pathname;
    if (!path.startsWith('/api/'))
      return request.method() === 'GET' ? route.continue() : route.abort();
    if (await intercept?.(route, path)) return;
    const respond = (json) => route.fulfill({ json });
    if (path === '/api/auth/login') {
      const expiry = Buffer.from(
        JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }),
      ).toString('base64url');
      return respond({ token: 'fixture.' + expiry + '.fixture', user });
    }
    if (request.method() !== 'GET') return route.abort();
    if (path === '/api/auth/me') return respond(user);
    if (path === '/api/assignees')
      return respond(data.users.map(({ id, name }) => ({ id, name })));
    if (path.endsWith('/release')) {
      releases++;
      const application = data.applications.find(
        (row) => row.id === Number(path.split('/')[3]),
      );
      return respond({
        name: application.github_owner + '/' + application.github_repo,
        state: 'available',
        tag: 'test-release',
        releaseUrl: 'https://example.org/release',
      });
    }
    return respond(
      data[path.slice(5).replace('maintenance-tasks', 'maintenance')],
    );
  });
  const find = (selector) => page.locator(selector);
  const go = async (path, selector) => {
    await page.goto(origin + '/#/' + path);
    await expect(find(selector)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
  };
  await go('login', '[data-form=login]');
  await find('[name=email]').fill(user.email);
  await find('[name=password]').fill('fixture-password');
  await find('[type=submit]').click();
  await expect(find('.overview-page')).toBeVisible();
  return { page, find, go, releases: () => releases };
}

async function publicLanding() {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError');
      },
    });
    // The intro class can disappear before the hero image finishes loading.
    document.addEventListener('animationstart', (event) => {
      if (event.animationName !== 'landing-enter' || window.introDelays) return;
      window.introDelays = Array.from(
        document.querySelectorAll('.hero-copy > *, #demo'),
        (node) => getComputedStyle(node).animationDelay,
      );
    });
  });
  const blocked = [];
  await page.route('**/*', (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (
      url.origin !== origin ||
      url.pathname.startsWith('/api/') ||
      request.method() !== 'GET'
    ) {
      blocked.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  const find = (selector) => page.locator(selector);
  const templates = [];
  page.on('request', (request) => {
    if (request.url().includes('/frontend/views/'))
      templates.push(new URL(request.url()).pathname);
  });
  await page.route('**/views/delete-dialog.html', (route) => route.abort());
  await page.goto(origin);
  await expect(find('.landing h1')).toContainText('Your homelab');
  await expect
    .poll(() => find('.hero-art img').evaluate((el) => el.naturalWidth))
    .toBeGreaterThan(0);
  assert.deepEqual(templates, ['/frontend/views/landing.html']);
  await expect(find('.hero-copy [data-start]')).toHaveText('Create account');
  await expect
    .poll(() => page.evaluate(() => window.introDelays))
    .toEqual(['0s', '0.045s', '0.09s', '0.135s']);
  await expect(find('.landing-intro')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(find('.skip-link')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(find('.landing-header .brand')).toBeFocused();
  await find('.hero-copy a[href="#/home/demo"]').click();
  await expect(find('#demo')).toBeFocused();
  await find('[data-example="1"]').click();
  await expect(find('.demo-detail h3')).toHaveText('beacon');
  await page.setViewportSize({ width: 667, height: 320 });
  await expect(find('.demo-apps button')).toHaveAccessibleName(
    /View deployment: Gitea/,
  );
  await expect(find('.demo-apps button .icon:last-child')).toBeVisible();
  await find('.demo-apps button').press('Enter');
  await expect(find('.demo-detail h3')).toHaveText('Gitea');
  await expect(find('.demo-detail h3')).toBeFocused();
  await expect(find('.demo-detail h3')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Tab');
  await expect(find('[data-demo-task]')).toBeFocused();
  await expect(find('.demo-detail > div')).toHaveCSS('animation-name', 'none');
  await find('[data-demo-task]').press('Enter');
  await expect(find('.demo-detail h3')).toHaveText('Test repository recovery');
  await expect(find('.demo-detail h3')).toBeFocused();
  await expect(find('.demo-detail h3')).toBeInViewport({ ratio: 1 });
  await expect(find('[data-due]')).toHaveText('Due 16 Jun');
  await page.setViewportSize({ width: 390, height: 740 });
  await page.evaluate(() => {
    window.demoAnimations = [];
    document.addEventListener('animationstart', (event) =>
      window.demoAnimations.push(event.animationName),
    );
  });
  const originalButton = await find('[data-toggle-task]').elementHandle();
  await find('[data-toggle-task]').click();
  await expect(find('.demo-detail .status-badge')).toHaveText('Completed');
  await expect(find('.demo-done small')).toHaveText('Completed');
  assert.ok(await originalButton.evaluate((el) => el.isConnected));
  await expect
    .poll(() => page.evaluate(() => window.demoAnimations))
    .toContain('check-in');
  await expect(find('[data-toggle-task]')).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(find('.demo-detail .status-completed .icon')).toHaveCSS(
    'animation-name',
    'none',
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await find('[data-example="0"]').click();
  await find('[data-example="1"]').click();
  await find('summary').first().click();
  await page.keyboard.press('Tab');
  await find('summary').nth(1).click();
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((effect) => effect.finished.catch(() => {})),
    ),
  );
  assert.deepEqual(await page.evaluate(() => window.demoAnimations), [
    'check-in',
  ]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await find('summary').nth(1).press('Enter');
  await find('summary').first().press('Enter');
  await expect(find('#faq details[open]')).toHaveCount(0);
  await find('[data-demo-tab=servers]').click();
  await find('[data-demo-tab=tasks]').click();
  await expect(find('.demo-detail > div')).toHaveCSS('animation-name', 'none');
  await expect(find('.demo-detail .status-badge')).toHaveText('Completed');
  await find('[data-toggle-task]').click();
  await expect(find('.demo-detail .status-badge')).toHaveText('Open');
  await expect(find('.demo-done')).toHaveCount(0);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  await page.setViewportSize({ width: 390, height: 740 });
  const menu = find('.landing-menu');
  await page.evaluate(() => window.scrollTo(0, 0));
  const hero = await find('.hero-copy').boundingBox();
  await menu.click();
  await expect(find('#landing-links')).toBeVisible();
  assert.deepEqual(await find('.hero-copy').boundingBox(), hero);
  await page.setViewportSize({ width: 1024, height: 740 });
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 390, height: 740 });
  await expect(find('#landing-links')).toBeHidden();
  await menu.click();
  await menu.press('Escape');
  await expect(menu).toBeFocused();
  await expect(find('#landing-links')).toBeHidden();
  await menu.click();
  await find('a[href="#/home/faq"]').click();
  await expect(find('#faq')).toBeInViewport();
  await expect(find('#landing-links')).toBeHidden();
  await find('#faq summary').first().press('Enter');
  await expect(find('#faq details[open] p')).toContainText('regular user');
  await find('.landing-footer [data-start]').click();
  await expect(find('#retry-templates')).toBeVisible();
  await page.unroute('**/views/delete-dialog.html');
  await find('#retry-templates').click();
  await expect(find('[data-form=register]')).toBeVisible();
  await expect(find('.form-intro')).toContainText('Admins add servers');
  assert.equal(
    templates.filter((path) => path.endsWith('/landing.html')).length,
    1,
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await find('.auth-page .brand').click();
  await expect(find('.hero-copy h1')).toHaveCSS('animation-name', 'none');
  await expect(find('.hero-art img')).toHaveCSS('animation-name', 'none');
  await find('.landing-header .landing-login').click();
  await expect(find('[data-form=login]')).toBeVisible();
  await page.goto(origin + '/#/home/demo');
  await expect(find('#demo')).toBeInViewport();
  await expect(find('.demo-detail h3')).toHaveText('atlas');
  await page.setViewportSize({ width: 320, height: 568 });
  await find('#demo').evaluate((el) => el.scrollIntoView());
  await find('.demo-apps button').click();
  await expect(find('[data-demo-task]')).toBeInViewport({ ratio: 1 });
  for (const size of [100, 125, 150, 200]) {
    await page.evaluate(
      (size) => (document.documentElement.style.fontSize = size + '%'),
      size,
    );
    for (const width of [320, 360, 390, 768, 896, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      for (const tab of ['servers', 'deployments', 'tasks']) {
        await find('[data-demo-tab=' + tab + ']').click();
        await find('[data-example="2"]').click();
        assert.ok(
          await page.evaluate(() =>
            [
              document.documentElement,
              ...document.querySelectorAll(
                '.demo-detail, .demo-window,button,.button,.landing-header > div',
              ),
            ].every((el) => el.scrollWidth <= el.clientWidth + 1),
          ),
          tab + ' at ' + width + 'px, ' + size + '%',
        );
      }
    }
  }
  await page.goto(origin + '/#/servers');
  await expect(find('[data-form=login]')).toBeVisible();
  assert.deepEqual(blocked, []);
  await page.close();
  const session = await workspace('user', seedData());
  await session.go('home', '.landing');
  await expect(session.find('.landing-login')).toHaveCount(0);
  await session.find('.hero-copy [data-start]').click();
  await expect(session.find('.overview-page')).toBeVisible();
  await session.page.goto(origin);
  await expect(session.find('.overview-page')).toBeVisible();
  await session.page.close();
  console.log(
    'PASS: landing, local demo, keyboard and mobile navigation, reduced motion, account paths and returning sessions.',
  );
}

async function pendingActions() {
  const data = seedData();
  let resumeSave,
    resumeDelete,
    offline = false;
  const saveGate = new Promise((resolve) => (resumeSave = resolve));
  const deleteGate = new Promise((resolve) => (resumeDelete = resolve));
  const { page, find, go } = await workspace('admin', data, async (route) => {
    if (offline) {
      await route.abort();
      return true;
    }
    const req = route.request();
    if (req.method() === 'PATCH') {
      await saveGate;
      data.maintenance[0].title = req.postDataJSON().title;
      await route.fulfill({ json: data.maintenance[0] });
      return true;
    }
    if (req.method() === 'DELETE') {
      await deleteGate;
      await route.fulfill({
        status: 409,
        json: { error: 'Test deletion failed' },
      });
      return true;
    }
  });
  await go('maintenance/1/edit', '[name=title]');
  await find('[name=title]').fill('Saved title');
  await find('form [type=submit]').click();
  await expect(find('[name=title]')).toBeDisabled();
  await expect(
    find('form :is(input,textarea,select,button):enabled'),
  ).toHaveCount(0);
  resumeSave();
  await expect(find('.record-heading h2')).toHaveText('Saved title');
  await expect(find('#notice')).toHaveCSS('transition-property', /translate/);
  await find('[data-action=delete]').click();
  await find('[data-action=confirm-delete]').click();
  await expect(find('[data-action=cancel-delete]')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(find('dialog')).toBeVisible();
  resumeDelete();
  await expect(find('dialog .form-error')).toBeFocused();
  await expect(find('[data-action=confirm-delete]')).toBeEnabled();
  await find('[data-action=cancel-delete]').click();
  await go('servers/1', '.specifications');
  offline = true;
  await find('.app-header [data-action=refresh]').click();
  await expect(find('[data-offline]')).toBeVisible();
  await find('.record-index input').fill('beacon');
  await expect(find('.record-heading h2')).toHaveText('beacon');
  await expect(find('[data-action=delete]')).toBeDisabled();
  await page.close();
}

async function taskNavigation() {
  const data = seedData();
  data.users.push({ ...data.users[1], id: 3, email: 'second@example.test' });
  data.maintenance[0].due_on = '2000-01-01';
  data.maintenance[1].due_on = '2099-01-01';
  data.deployments[0].status = 'planned';
  data.deployments[0].installed_version = '';
  const { page, find, go } = await workspace('admin', data);
  await expect(find('.server-index')).toContainText('Planned');
  await go('users/2', '.record-heading');
  const userRow = find('.record-row[href="#/users/2"]');
  await expect(userRow).toContainText(/1\s+assigned\s+task/);
  data.maintenance[0].assigned_user_id = 2;
  await find('.app-header [data-action=refresh]').click();
  await expect(userRow).toContainText(/2\s+assigned\s+tasks/);
  data.maintenance[0].assigned_user_id = 1;
  await find('.app-header [data-action=refresh]').click();
  await expect(userRow).toContainText(/1\s+assigned\s+task/);
  await find('[data-action=delete]').click();
  await expect(find('dialog')).toContainText(data.users[1].email);
  await page.keyboard.press('Escape');
  await go('maintenance/new', '[name=assigned_user_id]');
  await expect(find('[name=assigned_user_id]')).toContainText(
    'second@example.test',
  );
  await expect(find('[name=title]')).toBeFocused();
  await find('[name=assigned_user_id]').selectOption('3');
  await expect(find('#field-assigned_user_id-summary')).toContainText(
    'second@example.test',
  );
  await find('[name=title]').fill('Draft with removed assignee');
  await find('[name=target]').selectOption('server:1');
  data.users.pop();
  const assignee = find('[name=assigned_user_id]');
  for (let refresh = 0; refresh < 2; refresh++) {
    const previous = await assignee.elementHandle();
    await find('.app-header [data-action=refresh]').click();
    await previous.waitForElementState('hidden');
    await expect(assignee).toHaveValue('3');
    await expect(assignee.locator('option:checked')).toBeDisabled();
    await expect(find('[name=title]')).toHaveValue(
      'Draft with removed assignee',
    );
  }
  await find('form [type=submit]').click();
  await expect(assignee).toHaveAttribute('aria-invalid', 'true');
  await expect(find('.field-error')).toContainText('no longer available');
  await assignee.selectOption('');
  await expect(find('#field-assigned_user_id-summary')).toHaveText(
    'Unassigned',
  );
  assert.ok(await assignee.evaluate((field) => field.form.checkValidity()));
  page.once('dialog', (d) => d.accept());
  await find('[data-cancel]').click();
  const status = find('[name=status_filter]');
  const scope = (name) => find('[data-scope=' + name + ']');
  await scope('overdue').click();
  await status.selectOption('open');
  await expect(scope('overdue')).toHaveAttribute('aria-pressed', 'true');
  await expect(find('.record-row')).toHaveCount(1);
  await scope('mine').click();
  await expect(status).toHaveValue('open');
  await scope('overdue').click();
  await expect(find('.record-row')).toHaveCount(1);
  await status.selectOption('');
  await scope('completed').click();
  await find('.brand').click();
  await find('[data-maintenance] .section-heading a').click();
  await expect(scope('all')).toHaveAttribute('aria-pressed', 'true');
  await expect(find('.record-row')).toHaveCount(data.maintenance.length);
  await find('.record-row').nth(1).press('Enter');
  await expect(find('.record-heading h2')).toBeFocused();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await find('.workspace-search').click();
    await expect(find('.search-dialog')).toHaveCSS('animation-name', 'none');
    const input = find('.search-dialog input');
    const top = (await input.boundingBox()).y;
    await input.fill('atlas');
    await expect(find('.search-results')).toContainText(
      'Review Paperless release notes',
    );
    await input.fill('no such record');
    assert.equal((await input.boundingBox()).y, top);
    await page.keyboard.press('Escape');
    await expect(find('.search-dialog')).toHaveCount(0);
  }
  await find('.back-to-list').click();
  await expect(find('.record-row').nth(1)).toBeFocused();
  await page.close();
}

async function responsiveWorkspace() {
  const data = seedData();
  data.maintenance = Array.from({ length: 32 }, (_, index) => ({
    ...data.maintenance[0],
    title: 'Task ' + (index + 1),
    id: index + 1,
  }));
  const { page, find, go, releases } = await workspace('user', data);
  await expect(find('[data-maintenance]')).toContainText('You’re caught up');
  await expect(find('.task-title')).toHaveCount(0);
  await go('maintenance/31', '.record-heading');
  const selected = find('.record-row.selected');
  await expect(selected).toBeInViewport({ ratio: 0.95 });
  await page.setViewportSize({ width: 390, height: 740 });
  await go('deployments', '.index-filter');
  await expect(find('.record-row.selected')).toHaveCount(0);
  assert.equal(releases(), 0);
  await page.setViewportSize({ width: 1024, height: 740 });
  await expect(find('.release-link')).toBeVisible();
  assert.equal(releases(), 1);
  await go('servers/1', '.specifications');
  await expect(find('table').last()).toContainText(
    'Paperless-ngx / production on atlas',
  );
  for (const width of [
    1440, 1280, 1121, 1024, 851, 850, 768, 651, 650, 390, 360, 320,
  ]) {
    await page.setViewportSize({ width, height: 740 });
    assert.ok(
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll('.table-scroll'),
        ].every((node) => node.scrollWidth <= node.clientWidth + 1),
      ),
      'Overflow at ' + width,
    );
    if (width <= 650)
      assert.ok((await find('td a').first().boundingBox()).height >= 44);
  }
  await page.close();
}
async function designChecks() {
  const data = seedData();
  data.maintenance[0].due_on = '2000-01-01';
  const { page, find, go } = await workspace('admin', data);
  await page.setViewportSize({ width: 390, height: 800 });
  for (const selector of [
    '.task-title',
    '.task-context a',
    '.server-summary li a',
  ]) {
    assert.ok(
      (await find(selector).first().boundingBox()).height >= 48,
      selector,
    );
  }
  await go('servers/1', '.specifications');
  await expect(find('td.late').first()).toContainText('Overdue · 01 Jan 2000');
  await expect(find('tr:has(.status-completed) .late')).toHaveCount(0);
  const badge = find('td .status-badge').first();
  assert.ok(
    await badge.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return el.offsetWidth - range.getBoundingClientRect().width >= 15;
    }),
    'Badge needs visible horizontal padding',
  );
  await go('maintenance', '.task-filters');
  for (const scale of [100, 125, 150, 200]) {
    await page.evaluate(
      (size) => (document.documentElement.style.fontSize = size + '%'),
      scale,
    );
    for (const width of [320, 390, 651, 851, 1121, 1360]) {
      await page.setViewportSize({ width, height: 800 });
      const menu = find('.section-menu');
      if (await menu.isVisible()) await menu.click();
      await expect(find('.section-nav')).toBeVisible();
      assert.ok(
        await page.evaluate(() => {
          const nav = document.querySelector('.section-nav');
          const controls = document.querySelectorAll(
            '.section-nav a,.task-filters button,.button',
          );
          return (
            [document.documentElement, nav, ...controls].every(
              (el) => el.scrollWidth <= el.clientWidth + 1,
            ) &&
            [...controls].every(
              (el) => getComputedStyle(el).whiteSpace === 'nowrap',
            )
          );
        }),
        'Text reflow at ' + width + 'px and ' + scale + '%',
      );
      assert.ok(
        await page.evaluate(() => {
          const links = [...document.querySelectorAll('.section-nav a')];
          return links.every((link, i) => {
            if (!i) return true;
            const rect = link.getBoundingClientRect();
            const above = links
              .slice(0, i)
              .map((a) => a.getBoundingClientRect())
              .findLast((b) => b.x === rect.x);
            const prev = links[i - 1].getBoundingClientRect();
            const hit = (x, y) =>
              document.elementFromPoint(x, y)?.closest('a') === link;
            if (above && !hit(rect.x + rect.width / 2, above.bottom + 0.5))
              return false;
            return (
              rect.y !== prev.y ||
              hit(prev.right + 0.5, rect.y + rect.height / 2)
            );
          });
        }),
        'Navigation boundary at ' + width + 'px and ' + scale + '%',
      );
      if (await menu.isVisible()) {
        await menu.press('Escape');
        await expect(menu).toBeFocused();
        await expect(find('.section-nav')).toBeHidden();
      }
    }
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = '125%'));
  await page.setViewportSize({ width: 320, height: 800 });
  const completed = find('[data-scope=completed]');
  await completed.click();
  await expect(completed).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() =>
      completed.evaluate((el) => {
        const group = el.parentElement;
        const style = getComputedStyle(group, '::before');
        const transform = new DOMMatrix(style.transform);
        const origin = group.getBoundingClientRect();
        const button = el.getBoundingClientRect();
        return (
          Math.abs(origin.x + parseFloat(style.left) + transform.e - button.x) <
            1 &&
          Math.abs(origin.y + parseFloat(style.top) + transform.f - button.y) <
            1
        );
      }),
    )
    .toBe(true);
  await find('[data-scope=all]').press('Enter');
  assert.equal(
    await completed.evaluate(
      (el) => getComputedStyle(el.parentElement, '::before').transitionDuration,
    ),
    '0s',
  );
  await page.evaluate(() => (document.documentElement.style.fontSize = ''));
  await page.setViewportSize({ width: 1280, height: 800 });
  await go('servers/1', '.specifications');
  await find('.search-field input').focus();
  await find('.search-field input').press('Tab');
  await expect(find('.record-row').first()).toBeFocused();
  assert.ok(
    await find('.record-row')
      .first()
      .evaluate((row) => {
        const box = row.getBoundingClientRect(),
          list = row.parentElement.getBoundingClientRect();
        const style = getComputedStyle(row),
          edge =
            parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
        return (
          edge >= 3 &&
          box.left - list.left >= edge &&
          list.right - box.right >= edge &&
          box.top - list.top >= edge
        );
      }),
    'Unclipped keyboard focus ring',
  );
  await page.close();
}
async function progressiveResults() {
  const data = seedData();
  data.maintenance = Array.from({ length: 128 }, (_, i) => ({
    ...data.maintenance[i % 4],
    id: i + 1,
    title: 'Test task ' + (i + 1),
  }));
  const { page, find, go } = await workspace('user', data);
  await page.setViewportSize({ width: 390, height: 800 });
  await go('maintenance', '.task-filters');
  await find('[data-scope=mine]').click();
  await expect(find('.record-row')).toHaveCount(32);
  await find('[data-scope=all]').click();
  const search = find('.record-index input');
  await search.fill('Test task 127');
  await expect(find('.record-row')).toHaveCount(1);
  await search.fill('');
  await expect(find('.record-row')).toHaveCount(128);
  const target = find('.record-row[href="#/maintenance/127"]');
  await target.press('Enter');
  await expect(find('.back-to-list')).toBeVisible();
  await find('.back-to-list').press('Enter');
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport();
  await page.close();
}
async function emptyAndEditing() {
  const data = seedData(),
    task = data.maintenance[2];
  data.maintenance = [];
  const { page, find, go } = await workspace('user', data);
  await go('maintenance', '.record-detail');
  await expect(find('[data-add]')).toContainText('Create first task');
  await expect(find('[data-action=clear-search]')).toHaveCount(0);
  task.due_on = '2000-01-01';
  data.maintenance = [task];
  await find('.app-header [data-action=refresh]').click();
  await expect(find('.record-row')).toHaveCount(1);
  await go('maintenance/3/edit', '[name=status]');
  await expect(find('.task-edit-context')).toContainText('beacon');
  await expect(find('.task-edit-context')).toContainText('Overdue');
  await find('[name=status]').selectOption('completed');
  await find('form [type=submit]').click();
  await expect(find('[name=outcome]')).toBeFocused();
  page.once('dialog', (dialog) => dialog.accept());
  await go('account', '[data-form=account]');
  await find('[name=password]').fill('fixture-value');
  page.once('dialog', (dialog) => dialog.dismiss());
  await find('.app-header [data-action=refresh]').click();
  await expect(find('[name=password]')).toHaveValue('fixture-value');
  await find('[name=confirm_password]').fill('fixture-other');
  await find('form [type=submit]').click();
  await expect(find('[name=confirm_password]')).toBeFocused();
  await expect(find('[name=confirm_password]')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await page.close();
}
async function feedback() {
  const data = seedData();
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let failLogin = false;
  let releaseRequests = 0;
  const { page, find, go } = await workspace(
    'user',
    data,
    async (route, path) => {
      if (path.endsWith('/release')) {
        await gate;
        if (++releaseRequests > 1) {
          await route.fulfill({
            status: 403,
            json: { error: 'Release access denied.' },
          });
          return true;
        }
        await route.fulfill({
          json: {
            state: 'available',
            name: 'immich-app/immich',
            tag: 'fixture',
            releaseUrl: 'https://example.test/notes',
          },
        });
        return true;
      }
      if (failLogin && path === '/api/auth/login') {
        await route.fulfill({
          status: 401,
          json: { error: 'Invalid sign-in' },
        });
        return true;
      }
    },
  );
  await go('deployments/1', '.release-placeholder');
  const retry = find('[data-action=retry-upstream]');
  const top = (await retry.boundingBox()).y;
  release();
  await expect(find('.release-link')).toBeVisible();
  assert.equal((await retry.boundingBox()).y, top);
  await retry.click();
  await expect(find('[data-upstream-result]')).toContainText(
    'Release access denied.',
  );
  await expect(find('[data-upstream-result]')).toHaveAttribute(
    'aria-busy',
    'false',
  );
  assert.equal(releaseRequests, 2);
  await find('.account-menu summary').click();
  await find('[data-action=logout]').click();
  failLogin = true;
  await find('[name=email]').fill('test@example.test');
  await find('[name=password]').fill('fixture-password');
  await find('form button').click();
  await expect(find('.form-error')).toBeFocused();
  await go('register', '[name=confirm_password]');
  await find('[name=name]').fill('Test');
  await find('[name=email]').fill('test@example.test');
  await find('[name=password]').fill('fixture-password');
  await find('[name=confirm_password]').fill('different-password');
  await find('form button').click();
  await expect(find('[name=confirm_password]')).toBeFocused();
  await expect(find('[name=confirm_password]')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await page.close();
}

async function noTargets() {
  const data = seedData();
  data.maintenance = [];
  data.servers = [];
  data.deployments = [];
  const { page, find, go } = await workspace('user', data);
  await go('maintenance', '.record-detail');
  await expect(find('[data-add]')).toHaveCount(0);
  await expect(find('.record-detail')).toContainText(
    'An admin needs to add a server',
  );
  await page.close();
}
async function mobileWorkflows() {
  const data = seedData();
  const { page, find, go } = await workspace(
    'admin',
    data,
    async (route, path) => {
      if (
        path === '/api/maintenance-tasks/1' &&
        route.request().method() === 'PATCH'
      ) {
        Object.assign(data.maintenance[0], route.request().postDataJSON());
        await route.fulfill({ json: data.maintenance[0] });
        return true;
      }
    },
  );
  await page.setViewportSize({ width: 320, height: 568 });
  await go('maintenance', '.task-filters');
  await expect(find('.record-row').first()).toBeInViewport({ ratio: 1 });
  await find('.search-field input').fill('Mina');
  await expect(find('.record-row')).toHaveCount(1);
  await expect(find('.record-row')).toContainText('Mina');
  await find('[data-action=clear-search]').click();
  await find('[data-scope=mine]').click();
  await find('[name=status_filter]').selectOption('completed');
  await find('[data-scope=all]').click();
  await expect(find('[name=status_filter]')).toHaveValue('');
  await expect(find('.record-row')).toHaveCount(data.maintenance.length);
  await go('deployments/2', '.record-heading');
  await expect(find('.api-caption')).toContainText('UTC');
  await find('[data-tab=maintenance]').click();
  const opener = find('[data-detail-panel=maintenance] a.button');
  await opener.click();
  await expect(find('#field-target-summary')).toContainText(
    'Paperless-ngx / production on atlas',
  );
  await expect(find('[name=target]')).toHaveAccessibleName(
    'Related record (required)',
  );
  await expect(find('[name=target]')).toHaveAccessibleDescription(
    /production on atlas/,
  );
  await page.setViewportSize({ width: 320, height: 260 });
  await expect(find('[name=title]')).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 568 });
  await find('.back-to-list').click();
  await expect(opener).toBeFocused();
  await expect(opener).toBeInViewport();
  await go('servers/1', '.specifications');
  await find('[data-action=delete]').click();
  await expect(find('dialog')).toContainText('2 deployments and 1 task');
  await expect(find('dialog li a')).toHaveCount(3);
  await expect(find('[data-action=confirm-delete]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await find('.search-dialog input').fill(data.servers[0].hostname);
  await expect(find('dialog .record-row')).toContainText(
    data.servers[0].hostname,
  );
  await page.keyboard.press('Enter');
  await expect(find('.record-heading h2')).toBeFocused();
  await expect(find('.record-heading h2')).toBeInViewport({ ratio: 1 });
  await go('deployments/new', '[name=installed_version]');
  await find('[name=application_id]').selectOption('1');
  await find('[name=server_id]').selectOption('1');
  await find('[name=label]').fill('test');
  await find('[name=status]').selectOption('running');
  await find('form [type=submit]').click();
  await expect(find('[name=installed_version]')).toBeFocused();
  await expect(find('[name=installed_version]')).toHaveAccessibleDescription(
    /Installed version is required/,
  );
  await expect(find('.field-error')).toBeInViewport();
  await find('[name=status]').selectOption('planned');
  await expect(find('[name=installed_version]')).toHaveJSProperty(
    'required',
    false,
  );
  await expect(find('.field-error')).toHaveCount(0);
  page.once('dialog', (d) => d.accept());
  await go('maintenance/1/edit', '[name=title]');
  await page.setViewportSize({ width: 667, height: 320 });
  await expect(find('[name=title]')).toBeInViewport({ ratio: 1 });
  await expect(find('.filter-toggle')).toBeVisible();
  await find('.filter-toggle').click();
  await expect(find('.task-filters')).toBeVisible();
  await find('[name=status]').selectOption('completed');
  await find('[name=outcome]').fill('Verified');
  await page.evaluate(() => {
    window.checks = [];
    window.accountTransitions = [];
    document.addEventListener('animationstart', (e) => {
      if (e.animationName === 'check-in')
        window.checks.push(getComputedStyle(e.target).animationDuration);
    });
    document.addEventListener('transitionstart', (e) => {
      if (e.target.matches('.account-panel'))
        window.accountTransitions.push(e.propertyName);
    });
  });
  await find('form [type=submit]').click();
  await expect(find('.status-completed .icon')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.checks))
    .toEqual(['0.16s']);
  await page.keyboard.press('Tab');
  await find('.account-menu summary').click();
  await expect
    .poll(() => page.evaluate(() => window.accountTransitions))
    .toContain('transform');
  await page.keyboard.press('Escape');
  await find('.account-menu summary').press('Enter');
  await expect(find('.account-panel')).toHaveCSS('transition-duration', '0s');
  assert.deepEqual(await page.evaluate(() => window.checks), ['0.16s']);
  await page.close();
}

async function expiredDemo() {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() =>
    sessionStorage.setItem('ledger.session', 'stale-fixture'),
  );
  await page.route('**/api/**', (route) =>
    route.fulfill({ status: 401, json: { error: 'Expired' } }),
  );
  await page.goto(origin + '/#/home/demo');
  await expect(page.locator('#demo')).toBeInViewport();
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem('ledger.session')),
    null,
  );
  await page.goto(origin + '/#/servers');
  await expect(page.locator('[data-form=login]')).toBeVisible();
  await page.close();
}

try {
  await publicLanding();
  await expiredDemo();
  await mobileWorkflows();
  console.log(
    'PASS: expired demo, mobile filters, task target and return path, short viewports, inline validation, dependency links, same-record search and one-shot feedback.',
  );
  await pendingActions();
  await taskNavigation();
  await responsiveWorkspace();
  await designChecks();
  await progressiveResults();
  await emptyAndEditing();
  await feedback();
  await noTargets();
  assert.deepEqual(errors, []);
  console.log(
    'PASS: pending writes, offline controls, task filters, progressive lists, enlarged text, navigation hit areas, duplicate names, search, keyboard focus, narrow tables, release loading, empty states and forms.',
  );
} finally {
  await browser.close();
}
