import * as auth from '../services/auth-service.js';
import * as ledger from '../services/ledger-service.js';
import { entities } from '../models/entities.js';
import { animateOnce, shell, errorPage, element } from '../views/ui.js';
import { authView, accountView } from '../views/auth.js';
import * as inventory from '../views/inventory.js';
import {
  clearFormError,
  showFormError,
  lockSubmission,
  syncRecordFields,
  hasPassword,
} from './forms.js';
import { beginEdit, capture, restore } from './drafts.js';
import { getUpstream, clearReleases } from '../services/upstream-service.js';
import { upstreamResult } from '../views/upstream.js';
import { setupMenu } from './menu.js';
import { openLanding } from './landing.js';
import { overviewView } from '../views/overview.js';
import {
  matchesRecord,
  setupNavigation,
  showDialog,
  revealRow,
  focusRoute,
} from './navigation.js';
const compact = matchMedia('(max-width: 650px)');
const destinations = new Map(),
  positions = new Map();
let disposeMenu;
let taskScope = 'all';
const app = document.querySelector('#app');
const searches = {},
  filters = {};
let edit, draft, deleting, expiryTimer, warningTimer;
let offline = false,
  saving = false,
  lastHidden = 0,
  refreshId = 0;
let routeSection = 'overview',
  upstreamRequest = 0,
  dirty = false,
  renderedHash = location.hash;
export function notify(message) {
  const node = document.querySelector('#notice');
  node.classList.toggle(
    'motion',
    document.documentElement.hasAttribute('data-pointer'),
  );
  node.textContent = message;
  node.hidden = false;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => {
    node.hidden = true;
  }, 4500);
}

function filteredRows(entity, data) {
  const needle = (searches[entity] || '').trim().toLowerCase();
  const today = entity === 'maintenance' ? inventory.todayInSarajevo() : null;
  return data[entity].filter((row) => {
    if (filters[entity] && row.status !== filters[entity]) return false;
    if (entity === 'maintenance') {
      if (
        taskScope === 'mine' &&
        row.assigned_user_id !== auth.currentUser().id
      )
        return false;
      if (taskScope === 'overdue' && !inventory.isOverdue(row, today))
        return false;
      if (taskScope === 'completed' && row.status !== 'completed') return false;
    }
    return matchesRecord(entity, row, data, needle);
  });
}
function clearFilters(entity) {
  searches[entity] = '';
  filters[entity] = '';
  if (entity === 'maintenance') taskScope = 'all';
}
function renderEntity(entity, id, action, user, previousId) {
  const data = ledger.snapshot(),
    isNew = id === 'new',
    editing = isNew || action === 'edit';
  let rows = filteredRows(entity, data);
  const listOnly = !id && compact.matches && data[entity].length > 0;
  const row = isNew || listOnly ? null : id ? ledger.get(entity, id) : rows[0];
  if (
    isNew &&
    entity === 'maintenance' &&
    !data.servers.length &&
    !data.deployments.length
  )
    return inventory.workspace(
      entity,
      [],
      null,
      data,
      user,
      inventory.inventoryDetail(entity, null, data, user),
    );
  if (row && !rows.includes(row)) {
    clearFilters(entity);
    rows = data[entity];
  }
  if (isNew && action) {
    const [kind, key] = action.split(':');
    if (!ledger.get(kind + 's', key))
      return errorPage(404, 'That maintenance target no longer exists.');
  }
  if (id && !isNew && !row)
    return errorPage(
      404,
      'This record does not exist. It may have been removed.',
    );
  if (
    editing &&
    user.role !== 'admin' &&
    (entity !== 'maintenance' || (!isNew && row.assigned_user_id !== user.id))
  )
    return errorPage(403, 'You do not have permission to edit this record.');
  if (editing && !isNew && entity === 'users' && row.id === user.id)
    return errorPage(403, 'Use Your account to edit your own profile.');
  const detail = listOnly
    ? document.createDocumentFragment()
    : editing
      ? inventory.editForm(
          entity,
          isNew ? { target: action } : row,
          data,
          user,
          isNew,
        )
      : !row && data[entity].length
        ? element('no-selection')
        : inventory.inventoryDetail(entity, row, data, user);
  return inventory.workspace(entity, rows, row, data, user, detail, {
    restoreId: listOnly ? previousId : undefined,
    source: isNew && entity === 'maintenance' ? action : undefined,
    scope: taskScope,
    search: searches[entity],
    filter: filters[entity],
    hasSelection: Boolean(id),
    editing,
  });
}
export function render() {
  disposeMenu?.();
  disposeMenu = null;
  if (auth.currentUser() && app.querySelector('.app-header') && !edit) {
    const state = {
      top: window.scrollY,
      maintenanceTarget: app.querySelector(
        '[data-detail-panel="maintenance"]:not([hidden]) a.button',
      )?.hash,
      list: app.querySelector('.record-list')?.scrollTop || 0,
    };
    positions.set(renderedHash, state);
    // The desktop index can show the first record without an ID in its URL.
    const selected = app.querySelector('.record-list [aria-current]')?.hash;
    if (selected && location.hash.startsWith('#/maintenance/new/'))
      positions.set(selected, state);
  }
  const previousSection = routeSection;
  const previousId = Number(renderedHash.split('/')[2]);
  const previousListTop = app.querySelector('.record-list')?.scrollTop;
  dirty = false;
  edit = null;
  deleting = null;
  // Overview shortcuts always open an unfiltered collection.
  const all = location.hash.match(/^#\/(servers|maintenance)\/all$/);
  if (all) {
    clearFilters(all[1]);
    const indexHash = '#/' + all[1];
    positions.delete(indexHash);
    history.replaceState(null, '', indexHash);
  }
  renderedHash = location.hash;
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const [section = 'overview', id, action] = parts;
  routeSection = section;
  const user = auth.currentUser();
  if (user?.must_change_password && section !== 'account')
    return navigate('#/account');
  if (user && !user.must_change_password && !ledger.snapshot())
    return loading();
  if (
    (!user && !section) ||
    (section === 'home' &&
      parts.length <= 2 &&
      (!id || ['demo', 'guide', 'faq'].includes(id)))
  ) {
    openLanding(app, Boolean(user), id);
    return;
  }
  if (['login', 'register'].includes(section)) {
    if (user) {
      return navigate('#/overview');
    }
    app.replaceChildren(authView(section));
  } else if (!user) {
    return navigate('#/login');
  } else {
    let content;
    if (section === 'account') content = accountView(user);
    else if (section === 'users' && user.role !== 'admin')
      content = errorPage(
        403,
        'Only an admin can manage users. You can still read inventory and work on assigned maintenance.',
      );
    else if (
      Object.hasOwn(entities, section) &&
      (parts.length === 1 ||
        (parts.length === 2 && id === 'new') ||
        (parts.length === 3 &&
          section === 'maintenance' &&
          id === 'new' &&
          /^(server|deployment):[1-9]\d*$/.test(action)) ||
        (/^[1-9]\d*$/.test(id) &&
          (parts.length === 2 || (parts.length === 3 && action === 'edit'))))
    )
      content = renderEntity(
        section,
        id,
        action,
        user,
        previousSection === section ? previousId : undefined,
      );
    else if (section === 'overview' || section === '')
      content = overviewView(ledger.snapshot(), user);
    else content = errorPage(404, 'This page is not part of your workspace.');
    if (Object.hasOwn(entities, section) && id !== 'new' && !action) {
      if (id && content.querySelector('.record-detail'))
        destinations.set(section, location.hash);
      else destinations.delete(section);
    }
    for (const [key, hash] of destinations) {
      if (!ledger.snapshot() || !ledger.get(key, hash.split('/')[2]))
        destinations.delete(key);
    }
    const links = new Map(destinations);
    links.delete(section);
    app.replaceChildren(shell(user, section, content, links));
    const toggle = app.querySelector('.section-menu');
    if (toggle) disposeMenu = setupMenu(toggle);
    const saved = positions.get(renderedHash);
    const maintenanceTarget = saved?.maintenanceTarget;
    if (
      maintenanceTarget &&
      maintenanceTarget ===
        app.querySelector('[data-detail-panel="maintenance"] a.button')?.hash
    )
      showDetailTab(app.querySelector('[data-tab=maintenance]'));
    const list = app.querySelector('.record-list');
    if (list)
      list.scrollTop =
        (previousSection === section ? previousListTop : undefined) ??
        positions.get(renderedHash)?.list ??
        positions.get('#/' + section)?.list ??
        0;
    revealRow(list?.querySelector('[aria-current]'));
    syncFilters();
    const form = app.querySelector('form[data-form]');
    edit = beginEdit(
      form,
      section === 'account'
        ? user
        : form?.dataset.id
          ? ledger.get(section, id)
          : null,
    );
    if (draft && draft.userId === user.id && draft.route === location.hash) {
      if (edit) {
        restore(edit, draft);
        if (draft.reenterPassword)
          notify(
            'Your draft is restored. Re-enter the password fields to continue.',
          );
        dirty = true;
      } else notify('That draft can no longer be edited.');
      draft = null;
    }
    syncRecordFields(form);
    connectivity();
    scheduleExpiry();
  }
  const restoreScroll = previousSection !== section || !id;
  window.scrollTo(0, restoreScroll ? positions.get(renderedHash)?.top || 0 : 0);
  loadUpstream();
  document.title = `${section.charAt(0).toUpperCase() + section.slice(1)} · Homelab Ledger`;
}
async function loadUpstream(force = false) {
  const section = app.querySelector('[data-upstream]');
  if (!section || !section.getClientRects().length) return;
  const request = ++upstreamRequest,
    node = section.querySelector('[data-upstream-result]');
  const application = ledger
    .snapshot()
    .applications.find(
      (row) => row.id === Number(section.dataset.applicationId),
    );
  node.setAttribute('aria-busy', 'true');
  node.replaceChildren(
    upstreamResult({ state: 'loading' }, section.dataset.installed),
  );
  let result;
  try {
    result = await getUpstream(application, force);
  } catch (error) {
    if (error.expired || section.isConnected) await failure(error);
    return;
  }
  if (request !== upstreamRequest || !section.isConnected) return;
  node.replaceChildren(upstreamResult(result, section.dataset.installed));
  node.setAttribute('aria-busy', 'false');
}
function syncFilters() {
  const clear = app.querySelector('[data-action=clear-search]');
  if (!clear) return;
  const tasks = routeSection === 'maintenance';
  clear.hidden =
    !searches[routeSection] &&
    !filters[routeSection] &&
    (!tasks || taskScope === 'all');
  const toggle = app.querySelector('.filter-toggle');
  if (toggle) {
    const scope = app.querySelector(
      '[data-scope][aria-pressed=true]',
    )?.textContent;
    const status = app.querySelector('[name=status_filter]').selectedOptions[0]
      ?.textContent;
    const active = [
      tasks && taskScope !== 'all' && scope,
      filters[routeSection] && status,
    ].filter(Boolean);
    toggle.textContent =
      active.length > 1 ? '2 filters' : active[0] || 'Filters';
    toggle.setAttribute(
      'aria-label',
      active.length ? 'Filters · ' + active.join(' · ') : 'Filters',
    );
  }
  if (!tasks) return;
  const select = app.querySelector('[name=status_filter]');
  // Completed is a shortcut for all completed tasks. Only Mine needs the
  // additional status option to narrow that scope to personal completions.
  select.parentElement.hidden = taskScope === 'completed';
  const completed = select.querySelector('[value=completed]');
  completed.hidden = completed.disabled = taskScope !== 'mine';
}
function updateList() {
  if (!Object.hasOwn(entities, routeSection)) return;
  const data = ledger.snapshot(),
    rows = filteredRows(routeSection, data);
  const list = app.querySelector('.record-list');
  const id = Number(renderedHash.split('/')[2]);
  const selected =
    compact.matches && !id
      ? null
      : rows.find((row) => row.id === id) || rows[0];
  const previousHref = list.querySelector('[aria-current]')?.hash;
  list.replaceChildren(
    inventory.recordList(
      routeSection,
      rows,
      edit ? id : selected?.id,
      data,
      undefined,
      searches[routeSection]?.trim().toLowerCase(),
    ),
  );
  list.scrollTop = 0;
  revealRow(list.querySelector('[aria-current]'));
  syncFilters();
  if (compact.matches && !id) return;
  if (
    edit ||
    (selected && previousHref === '#/' + routeSection + '/' + selected.id)
  )
    return;
  const detail = app.querySelector('.record-detail');
  const back = detail.querySelector('.back-to-list');
  if (id && selected?.id !== id) {
    renderedHash = '#/' + routeSection;
    history.replaceState(null, '', renderedHash);
    destinations.delete(routeSection);
    app.querySelector('.workspace').classList.remove('has-selection');
  }
  detail.replaceChildren(
    back,
    selected
      ? inventory.inventoryDetail(
          routeSection,
          selected,
          data,
          auth.currentUser(),
        )
      : element('no-selection'),
  );
  connectivity();
  loadUpstream();
}
function showDetailTab(button) {
  for (const panel of app.querySelectorAll('[data-detail-panel]'))
    panel.hidden = panel.dataset.detailPanel !== button.dataset.tab;
  selectSegment(button);
  if (
    button.dataset.tab === 'record' &&
    !app.querySelector('[data-upstream-result]')?.childElementCount
  )
    loadUpstream();
}
function selectSegment(button) {
  const group = button.closest('.detail-tabs');
  for (const item of group.children)
    item.setAttribute('aria-pressed', String(item === button));
}
function navigate(hash) {
  const previous = renderedHash;
  history.replaceState(null, '', hash);
  render();
  focusRoute(app, previous);
}
function sizePlaceholder(node) {
  const section = location.hash.split('/')[1];
  // A guest visiting the public page should never see the inventory skeleton.
  node.classList.toggle('landing-placeholder', section === 'home' || !section);
  node.classList.toggle(
    'inventory-placeholder',
    Object.hasOwn(entities, section),
  );
  node.classList.toggle(
    'form-placeholder',
    ['login', 'register', 'account'].includes(section),
  );
}
function loading() {
  const page = element('loading-workspace');
  sizePlaceholder(page.querySelector('p'));
  if (offline) {
    const message = page.querySelector('p');
    message.removeAttribute('aria-label');
    message.className = '';
    message.textContent = 'Unable to load the workspace. Check the connection.';
    page
      .querySelectorAll('button')
      .forEach((button) => (button.hidden = false));
  }
  app.replaceChildren(page);
}
function connectivity() {
  const notice = app.querySelector('[data-offline]');
  if (!notice) return;
  notice.hidden = !offline;
  for (const control of app.querySelectorAll(
    '[type=submit], [data-action=delete], [data-action=confirm-delete], [data-action=revoke]',
  )) {
    control.disabled =
      offline || !!control.closest('form')?.querySelector('.conflict');
  }
}
function scheduleExpiry() {
  clearTimeout(expiryTimer);
  clearTimeout(warningTimer);
  const remaining = auth.expiry() - Date.now();
  warningTimer = setTimeout(() => {
    const warning = app.querySelector('[data-expiring]');
    if (warning) warning.hidden = false;
  }, remaining - 300000);
  expiryTimer = setTimeout(() => signOut(true), remaining);
}
function signOut(expired) {
  draft =
    expired && dirty
      ? capture(edit, auth.currentUser()?.id, renderedHash)
      : null;
  clearTimeout(warningTimer);
  clearTimeout(expiryTimer);
  refreshId++;
  dirty = false;
  offline = false;
  auth.logout();
  destinations.clear();
  positions.clear();
  taskScope = 'all';
  clearReleases();
  for (const obj of [searches, filters])
    for (const key of Object.keys(obj)) delete obj[key];
  if (expired && /^#\/home(?:\/(?:demo|guide|faq)?)?$/.test(location.hash)) {
    app.replaceChildren();
    return navigate(location.hash);
  }
  navigate('#/login');
  notify(expired ? 'Sign in again to continue.' : 'Logged out.');
}
async function failure(error, form) {
  if (error.name === 'AbortError') return;
  if (error.expired) return signOut(true);
  if (error.offline) {
    offline = true;
    if (
      !ledger.snapshot() &&
      !app.querySelector('[data-form=login],[data-form=register]')
    )
      loading();
    else connectivity();
  }
  if (
    error.status === 403 ||
    error.code === 'stale_record' ||
    error.status === 404
  ) {
    const wasDelete = deleting && form?.id === 'delete-dialog';
    await refresh();
    if (wasDelete && error.code === 'stale_record')
      return notify('Record changed. Review it and confirm deletion again.');
  }
  if (form?.isConnected) showFormError(form, error);
  else notify(error.message);
}
async function refresh(target) {
  if (saving && !target) return;
  const id = ++refreshId;
  if (!ledger.snapshot()) loading();
  try {
    const user = await auth.verify(() => id === refreshId);
    if (id !== refreshId) return;
    if (!user) return render();
    scheduleExpiry();
    await ledger.refresh(() => id === refreshId);
    if (id !== refreshId) return;
    offline = false;
    if (dirty && edit) draft = capture(edit, user.id, renderedHash);
    if (draft?.userId !== user.id) draft = null;
    const hash = draft?.route || target || location.hash || '#/overview';
    navigate(hash);
  } catch (error) {
    if (id !== refreshId || error.name === 'AbortError') return;
    if (error.expired) return signOut(true);
    offline = true;
    if (ledger.snapshot()) connectivity();
    else loading();
    notify(error.message);
  }
}
export function start() {
  history.scrollRestoration = 'manual';
  compact.addEventListener('change', () => {
    const workspace = app.querySelector('.workspace');
    if (!workspace || !ledger.snapshot()?.[routeSection]?.length) return;
    if (workspace.classList.contains('has-selection'))
      revealRow(workspace.querySelector('.record-list [aria-current]'));
    else updateList();
  });
  setupNavigation(app, ledger.snapshot, auth.currentUser);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      lastHidden = Date.now();
      return;
    }
    if (!auth.currentUser()) return;
    if (auth.expiry() <= Date.now()) return signOut(true);
    if (lastHidden && Date.now() - lastHidden >= 60000 && !hasPassword(app))
      refresh();
  });
  window.addEventListener('hashchange', () => {
    if (saving || (dirty && !window.confirm('Discard your unsaved changes?'))) {
      history.replaceState(null, '', renderedHash);
      return;
    }
    const previous = renderedHash;
    render();
    focusRoute(app, previous);
  });
  window.addEventListener('beforeunload', (event) => {
    if (dirty || saving) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  app.addEventListener(
    'invalid',
    (event) => {
      const field = event.target;
      const form = field.form;
      if (!form?.dataset.form) return;
      event.preventDefault();
      if (form.querySelector(':invalid') === field)
        showFormError(form, {
          field: field.name,
          message: field.validationMessage,
        });
    },
    true,
  );
  app.addEventListener('input', (event) => {
    const form = event.target.form;
    if (form?.querySelector('.field-error, .form-error:not([hidden])'))
      clearFormError(form);
    if (['outcome', 'installed_version'].includes(event.target.name))
      syncRecordFields(form);
    if (event.target.closest('[data-form="record"],[data-form="account"]'))
      dirty = true;
    if (event.target.matches('.record-index input[type="search"]')) {
      searches[routeSection] = event.target.value;
      updateList();
    }
  });
  app.addEventListener('change', (event) => {
    if (event.target.closest('[data-form="record"],[data-form="account"]'))
      dirty = true;

    if (['status', 'target', 'assigned_user_id'].includes(event.target.name))
      syncRecordFields(event.target.form);
    if (event.target.name === 'status_filter') {
      filters[routeSection] = event.target.value;
      updateList();
    }
  });
  app.addEventListener('click', async (event) => {
    document.querySelector('#notice').hidden = true;
    const control = event.target.closest('[data-action]');
    if (!control) return;
    const action = control.dataset.action;
    if (action === 'detail-tab') showDetailTab(control);
    if (action === 'toggle-filters')
      control.setAttribute(
        'aria-expanded',
        String(control.getAttribute('aria-expanded') !== 'true'),
      );
    if (action === 'task-filter') {
      taskScope = control.dataset.scope;
      if (taskScope === 'completed' || filters.maintenance === 'completed') {
        filters.maintenance = '';
        app.querySelector('[name=status_filter]').value = '';
      }
      selectSegment(control);
      updateList();
    }
    if (action === 'retry-upstream') return loadUpstream(true);
    if (action === 'refresh') {
      if (
        hasPassword(app) &&
        !window.confirm('Refreshing clears password fields. Refresh anyway?')
      )
        return;
      return refresh();
    }
    if (action === 'reauth') return signOut(true);
    if (action === 'discard') return render();
    if (action === 'review') {
      edit.version = edit.record.row_version;
      control.closest('.conflict').remove();
      edit.form.querySelector('[type=submit]').disabled = offline;
      edit.form.querySelector('input,select,textarea').focus();
    }
    if (saving) return;
    if (action === 'logout' || action === 'revoke') {
      if (dirty && !window.confirm('Discard your unsaved changes and log out?'))
        return;
      if (action === 'revoke') {
        try {
          await auth.revoke();
        } catch (error) {
          return failure(error);
        }
      }
      return signOut(false);
    }
    if (action === 'clear-search') {
      clearFilters(routeSection);
      if (routeSection === 'maintenance')
        selectSegment(app.querySelector('[data-scope=all]'));
      const search = app.querySelector('.record-index input');
      search.value = '';
      search.focus();
      const select = app.querySelector('[name=status_filter]');
      if (select) select.value = '';
      updateList();
    }
    if (action === 'delete' && !offline) {
      const entity = control.dataset.entity,
        row = ledger.get(entity, control.dataset.id);
      deleting = row;
      const dialog = inventory.deleteDialog(entity, row, ledger.snapshot());
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      app.append(dialog);
      showDialog(dialog);
    }
    if (action === 'cancel-delete')
      document.querySelector('#delete-dialog').close();

    if (action === 'confirm-delete' && !offline) {
      const dialog = control.closest('dialog');
      saving = true;
      refreshId++;
      clearFormError(dialog);
      const unlock = lockSubmission(dialog, control, 'Deleting…');
      try {
        await ledger.remove(
          control.dataset.entity,
          deleting,
          dialog.querySelector('input').value,
        );
        dialog.close();
        await refresh('#/' + control.dataset.entity);
        notify(
          offline
            ? 'Record removed. Refresh to update the list.'
            : 'Record removed.',
        );
      } catch (error) {
        unlock();
        saving = false;
        await failure(error, dialog);
      } finally {
        saving = false;
        if (dialog.open) connectivity();
      }
    }
  });
  app.addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-form]');
    if (!form) return;
    event.preventDefault();
    const action = form.dataset.form;
    const pointerSubmit = document.documentElement.hasAttribute('data-pointer');
    const signingIn = action === 'login' || action === 'register';
    if (saving || (!signingIn && offline) || form.querySelector('.conflict'))
      return;
    const input = Object.fromEntries(new FormData(form));
    const submit = form.querySelector('[type=submit]');
    refreshId++;
    clearFormError(form);
    const unlock = lockSubmission(
      form,
      submit,
      signingIn
        ? action === 'login'
          ? 'Signing in…'
          : 'Creating account…'
        : 'Saving…',
    );
    saving = true;
    try {
      if (signingIn) {
        await auth[action](input);
        offline = false;
        return await refresh('#/overview');
      }
      if (action === 'account') {
        const expired = await auth.updateAccount(input, edit.record);
        dirty = false;
        if (expired) return signOut(false);
        await refresh('#/account');
      } else {
        const entity = form.dataset.entity;
        const row = await ledger.save(entity, input, edit.record);
        dirty = false;
        if (entity === 'applications') clearReleases();
        const completed =
          entity === 'maintenance' &&
          row.status === 'completed' &&
          edit.record?.status !== 'completed';
        await refresh('#/' + entity + '/' + row.id);
        if (
          completed &&
          pointerSubmit &&
          document.documentElement.hasAttribute('data-pointer')
        )
          animateOnce(
            app.querySelector('.record-detail .status-completed .icon'),
            'completion-check',
          );
      }
      notify(
        offline ? 'Saved. Refresh to update the workspace.' : 'Changes saved.',
      );
    } catch (error) {
      unlock();
      saving = false;
      await failure(error, form);
    } finally {
      saving = false;
      if (form.isConnected && form.hasAttribute('aria-busy')) unlock();
      if (!signingIn) connectivity();
    }
  });
  refresh();
}
