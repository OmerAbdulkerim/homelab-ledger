import * as auth from '../services/auth-service.js';
import * as ledger from '../services/ledger-service.js';
import { entities } from '../models/entities.js';
import { shell, errorPage, element } from '../views/ui.js';
import { authView, accountView } from '../views/auth.js';
import * as inventory from '../views/inventory.js';
import { beginEdit, capture, restore } from './drafts.js';
import { getUpstream, clearReleases } from '../services/upstream-service.js';
import { upstreamResult } from '../views/upstream.js';
import { overviewView } from '../views/overview.js';
const app = document.querySelector('#app');
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  document.querySelector('#main')?.focus();
});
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
  node.textContent = message;
  node.hidden = false;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => {
    node.hidden = true;
  }, 4500);
}

function filteredRows(entity, data) {
  const needle = (searches[entity] || '').trim().toLowerCase();
  return data[entity].filter(
    (row) =>
      (!filters[entity] || row.status === filters[entity]) &&
      `${inventory.recordName(entity, row, data)} ${inventory.recordSubtitle(entity, row, data)} ${row.hostname || ''} ${row.installed_version || ''}`
        .toLowerCase()
        .includes(needle),
  );
}
function renderEntity(entity, id, action, user) {
  const data = ledger.snapshot(),
    isNew = id === 'new',
    editing = isNew || action === 'edit';
  const row =
    id && !isNew
      ? data[entity].find((item) => item.id === Number(id))
      : data[entity][0];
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
  const detail = editing
    ? inventory.editForm(entity, isNew ? {} : row, data, user, isNew)
    : inventory.inventoryDetail(entity, row, data, user);
  return inventory.workspace(
    entity,
    filteredRows(entity, data),
    row,
    data,
    user,
    detail,
    {
      search: searches[entity],
      filter: filters[entity],
      hasSelection: Boolean(id),
      editing,
    },
  );
}
export function render() {
  dirty = false;
  edit = null;
  deleting = null;
  renderedHash = location.hash;
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const [section = 'overview', id, action] = parts;
  routeSection = section;
  const user = auth.currentUser();
  if (user?.must_change_password && section !== 'account')
    return navigate('#/account');
  if (user && !user.must_change_password && !ledger.snapshot())
    return loading();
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
        (/^[1-9]\d*$/.test(id) &&
          (parts.length === 2 || (parts.length === 3 && action === 'edit'))))
    )
      content = renderEntity(section, id, action, user);
    else if (section === 'overview' || section === '')
      content = overviewView(ledger.snapshot(), user);
    else content = errorPage(404, 'This page is not part of your workspace.');
    app.replaceChildren(shell(user, section, content));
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
        dirty = true;
      } else notify('That draft can no longer be edited.');
      draft = null;
    }
    connectivity();
    scheduleExpiry();
  }
  loadUpstream();
  document.title = `${section.charAt(0).toUpperCase() + section.slice(1)} · Homelab Ledger`;
}
async function loadUpstream(force = false) {
  const section = app.querySelector('[data-upstream]');
  if (!section) return;
  const request = ++upstreamRequest,
    node = section.querySelector('[data-upstream-result]');
  const application = ledger
    .snapshot()
    .applications.find(
      (row) => row.id === Number(section.dataset.applicationId),
    );
  node.setAttribute('aria-busy', 'true');
  node.replaceChildren(element('loading-text'));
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
function showFormError(form, error) {
  document.querySelector('#notice').hidden = true;
  const target = form.querySelector('.form-error');
  target.textContent = error.message;
  target.hidden = false;
}
function updateList() {
  if (!Object.hasOwn(entities, routeSection)) return;
  const data = ledger.snapshot(),
    id = Number(location.hash.split('/')[2]) || data[routeSection][0]?.id;
  app
    .querySelector('.record-list')
    .replaceChildren(
      inventory.recordList(
        routeSection,
        filteredRows(routeSection, data),
        id,
        data,
      ),
    );
}
function navigate(hash) {
  history.replaceState(null, '', hash);
  render();
  document.querySelector('#main')?.focus({ preventScroll: true });
}
function loading() {
  const page = element('loading-workspace');
  if (offline) {
    page.querySelector('p').textContent =
      'Unable to load the workspace. Check the connection.';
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
  clearReleases();
  for (const obj of [searches, filters])
    for (const key of Object.keys(obj)) delete obj[key];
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
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      lastHidden = Date.now();
      return;
    }
    if (!auth.currentUser()) return;
    if (auth.expiry() <= Date.now()) return signOut(true);
    if (lastHidden && Date.now() - lastHidden >= 60000) refresh();
  });
  window.addEventListener('hashchange', () => {
    if (saving || (dirty && !window.confirm('Discard your unsaved changes?'))) {
      history.replaceState(null, '', renderedHash);
      return;
    }
    render();
    document.querySelector('#main')?.focus({ preventScroll: true });
  });
  window.addEventListener('beforeunload', (event) => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  app.addEventListener('input', (event) => {
    if (event.target.closest('[data-form="record"],[data-form="account"]'))
      dirty = true;
    if (event.target.matches('input[type="search"]')) {
      searches[routeSection] = event.target.value;
      updateList();
    }
  });
  app.addEventListener('change', (event) => {
    if (event.target.closest('[data-form="record"],[data-form="account"]'))
      dirty = true;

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
    if (action === 'detail-tab') {
      app.querySelectorAll('[data-detail-panel]').forEach((panel) => {
        panel.hidden = panel.dataset.detailPanel !== control.dataset.tab;
      });
      app
        .querySelectorAll('[data-action="detail-tab"]')
        .forEach((button) =>
          button.setAttribute('aria-pressed', String(button === control)),
        );
    }
    if (action === 'retry-upstream') return loadUpstream(true);
    if (action === 'refresh') return refresh();
    if (action === 'reauth') return signOut(true);
    if (action === 'discard') return render();
    if (action === 'review') {
      edit.version = edit.record.row_version;
      control.closest('.conflict').remove();
      edit.form.querySelector('[type=submit]').disabled = offline;
      edit.form.querySelector('input,select,textarea').focus();
    }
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
      searches[routeSection] = '';
      filters[routeSection] = '';
      app.querySelector('input[type=search]').value = '';
      const select = app.querySelector('[name=status_filter]');
      if (select) select.value = '';
      updateList();
    }
    if (action === 'delete') {
      const entity = control.dataset.entity,
        row = ledger.get(entity, control.dataset.id);
      deleting = row;
      app.querySelector('#delete-dialog')?.remove();
      app.append(inventory.deleteDialog(entity, row, ledger.snapshot()));
      document.querySelector('#delete-dialog').showModal();
    }
    if (action === 'cancel-delete')
      document.querySelector('#delete-dialog').close();

    if (action === 'confirm-delete' && !saving && !offline) {
      const dialog = control.closest('dialog');
      saving = true;
      control.disabled = true;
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
        saving = false;
        await failure(error, dialog);
      } finally {
        saving = false;
        control.disabled = offline;
      }
    }
  });
  app.addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-form]');
    if (!form) return;
    event.preventDefault();
    const action = form.dataset.form;
    const signingIn = action === 'login' || action === 'register';
    if (saving || (!signingIn && offline) || form.querySelector('.conflict'))
      return;
    const input = Object.fromEntries(new FormData(form));
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    saving = true;
    form.querySelector('.form-error').hidden = true;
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
        await refresh('#/' + entity + '/' + row.id);
      }
      notify(
        offline ? 'Saved. Refresh to update the workspace.' : 'Changes saved.',
      );
    } catch (error) {
      saving = false;
      await failure(error, form);
    } finally {
      saving = false;
      submit.disabled = !signingIn && offline;
    }
  });
  refresh();
}
