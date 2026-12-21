import { element, sections, text } from '../views/ui.js';
import {
  deploymentState,
  recordList,
  recordName,
  recordSubtitle,
  taskTargetName,
} from '../views/inventory.js';

export function matchesRecord(entity, row, data, query) {
  if (!query) return true;
  return [
    recordName(entity, row, data),
    recordSubtitle(entity, row, data),
    entity === 'maintenance' ? taskTargetName(row, data) : '',
    entity === 'deployments' ? deploymentState(row) : '',
    row.github_repo,
  ]
    .join(' ')
    .toLowerCase()
    .includes(query);
}

export function showDialog(dialog) {
  dialog.classList.toggle(
    'motion',
    document.documentElement.hasAttribute('data-pointer'),
  );
  dialog.showModal();
}

function searchWorkspace(app, data, user) {
  if (
    !app.querySelector('.workspace-search') ||
    app.querySelector('dialog[open]')
  )
    return;
  const dialog = element('search-dialog');
  const input = dialog.querySelector('input');
  const results = dialog.querySelector('.search-results');
  const sources = sections.filter(
    ([key]) => key !== 'overview' && (key !== 'users' || user.role === 'admin'),
  );
  function update() {
    const query = input.value.trim().toLowerCase();
    results.replaceChildren();
    let count = 0;
    for (const [key, label] of sources) {
      const rows = data[key].filter((row) =>
        matchesRecord(key, row, data, query),
      );
      if (!rows.length) continue;
      const title = document.createElement('h3');
      title.textContent = label;
      results.append(
        title,
        recordList(key, rows, null, data, undefined, query),
      );
      count += rows.length;
    }
    text(
      dialog,
      '[role=status]',
      count
        ? count + (count === 1 ? ' result' : ' results')
        : 'No matching records',
    );
    results.scrollTop = 0;
  }
  input.addEventListener('input', update);
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (event.key === 'Enter' && event.target === input) {
      event.preventDefault();
      results.querySelector('a')?.click();
    }
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const items = [input, ...results.querySelectorAll('a')];
    const next =
      items.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1);
    items[(next + items.length) % items.length].focus();
  });
  dialog.addEventListener('click', (event) => {
    const result = event.target.closest('a');
    if (result || event.target.closest('[data-action=close-search]'))
      dialog.close();
    if (
      result &&
      result.hash === location.hash &&
      !event.metaKey &&
      !event.ctrlKey
    ) {
      event.preventDefault();
      const heading = app.querySelector('.record-heading h2');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'start' });
    }
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  update();
  app.append(dialog);
  dialog.showModal();
}

export function setupNavigation(app, snapshot, currentUser) {
  window.visualViewport?.addEventListener('resize', revealField);
  app.addEventListener('focusin', () => requestAnimationFrame(revealField));
  const openSearch = () => searchWorkspace(app, snapshot(), currentUser());
  document.addEventListener('keydown', (event) => {
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === 'k' &&
      app.querySelector('.workspace-search')
    ) {
      event.preventDefault();
      openSearch();
    }
    const menu = app.querySelector('.account-menu[open]');
    if (menu && event.key === 'Escape') {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
  function dismissMenu(event) {
    const menu = app.querySelector('.account-menu[open]');
    if (menu && !menu.contains(event.target)) menu.open = false;
  }
  document.addEventListener('click', dismissMenu);
  document.addEventListener('focusin', dismissMenu);
  app.addEventListener('click', (event) => {
    if (event.target.closest('[data-action=search]')) openSearch();
  });
}

// Only scroll the index. The document has its own saved position.
export function revealRow(row) {
  if (!row || !row.getClientRects().length) return;
  const list = row.closest('.record-list');
  const item = row.getBoundingClientRect();
  const area = list.getBoundingClientRect();
  if (item.top < area.top + 6 || item.height > area.height)
    list.scrollTop += item.top - area.top - 6;
  else if (item.bottom > area.bottom - 6)
    list.scrollTop += item.bottom - area.bottom + 6;
}

function revealField() {
  const field = document.activeElement;
  if (!field?.matches('.ledger-form :is(input,select,textarea)')) return;
  const viewport = window.visualViewport;
  const top =
    Math.max(
      viewport?.offsetTop || 0,
      document.querySelector('.app-header')?.getBoundingClientRect().bottom ||
        0,
    ) + 8;
  const bottom =
    (viewport?.offsetTop || 0) + (viewport?.height || innerHeight) - 8;
  const control = field.getBoundingClientRect();
  const label = field.labels[0].getBoundingClientRect();
  const area = label.height <= bottom - top ? label : control;
  if (area.bottom > bottom) window.scrollBy(0, area.bottom - bottom);
  else if (area.top < top) window.scrollBy(0, area.top - top);
}

export function focusRoute(app, previousHash) {
  if (app.querySelector('.conflict, .landing')) return;
  const [, section, id] = location.hash.split('/');
  const [, previousSection, previousId] = previousHash.split('/');
  const returning =
    section === previousSection && !id && /^[1-9]\d*$/.test(previousId);
  const row =
    returning &&
    [...app.querySelectorAll('.record-list a')].find(
      (item) => item.hash === '#/' + section + '/' + previousId,
    );
  const detail = app.querySelector('.workspace.has-selection .record-detail');
  const source = previousHash.match(
    /^#\/maintenance\/new\/((?:deployment|server):\d+)$/,
  );
  const opener = source && app.querySelector('a[href="' + previousHash + '"]');
  const target =
    (opener?.getClientRects().length && opener) ||
    row ||
    detail?.querySelector('form input,form select,form textarea') ||
    detail?.querySelector('.record-heading h2') ||
    app.querySelector('#main');
  if (row) revealRow(row);
  target?.focus({ preventScroll: true });
  if (
    target &&
    target.id !== 'main' &&
    !document.documentElement.hasAttribute('data-pointer')
  ) {
    const box = target.getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight)
      target.scrollIntoView({ block: 'nearest' });
  }
}
