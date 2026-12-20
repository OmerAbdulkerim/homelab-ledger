import { httpUrl } from '../models/validation.js';
import { entities } from '../models/entities.js';
import {
  element,
  view,
  nodes,
  text,
  icon,
  link,
  actionLink,
  versionValue,
  timeLabel,
} from './ui.js';
import { upstreamContainer } from './upstream.js';

const zone = { timeZone: 'Europe/Sarajevo' };
const displayDate = new Intl.DateTimeFormat('en-GB', {
  ...zone,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const calendarDate = new Intl.DateTimeFormat('en-CA', zone);

export function dateLabel(value) {
  if (!value) return 'No date';
  const date =
    value.length === 10
      ? `${value}T12:00:00Z`
      : value.replace(' ', 'T') + (value.includes(' ') ? 'Z' : '');
  return displayDate.format(new Date(date));
}
export function todayInSarajevo() {
  return calendarDate.format(new Date());
}
function statusLabel(value) {
  return value[0].toUpperCase() + value.slice(1).replaceAll('_', ' ');
}
export function dueLabel(row, today) {
  if (!row.due_on) return 'No due date';
  if (row.status !== 'completed' && row.due_on === today) return 'Due today';
  return (isOverdue(row, today) ? 'Overdue · ' : '') + dateLabel(row.due_on);
}
export function isOverdue(row, today) {
  return row.status !== 'completed' && !!row.due_on && row.due_on < today;
}

// A successful refresh replaces the snapshot. Share its lookups across list
// rendering and search without keeping an old workspace alive after logout.
const indexes = new WeakMap();
function lookup(data) {
  if (!indexes.has(data)) {
    const byId = (rows) => new Map(rows.map((row) => [row.id, row]));
    const assigned = new Map();
    for (const { assigned_user_id: id } of data.maintenance) {
      if (id != null) assigned.set(id, (assigned.get(id) ?? 0) + 1);
    }
    indexes.set(data, {
      servers: byId(data.servers),
      applications: byId(data.applications),
      deployments: byId(data.deployments),
      users: byId(data.users),
      assigned,
    });
  }
  return indexes.get(data);
}

export function recordName(entity, row, data) {
  if (entity === 'deployments')
    return (
      lookup(data).applications.get(row.application_id)?.name ||
      'Unknown application'
    );
  return row.name || row.title;
}
export function recordSubtitle(entity, row, data) {
  if (entity === 'servers')
    return [row.hostname, row.purpose].filter(Boolean).join(' · ');
  if (entity === 'applications') return row.description;
  if (entity === 'deployments')
    return `${lookup(data).servers.get(row.server_id)?.name || 'Unknown server'} · ${row.label}`;
  if (entity === 'maintenance') {
    const owner = lookup(data).users.get(row.assigned_user_id);
    return [
      statusLabel(row.status),
      dateLabel(row.due_on),
      owner?.name || 'Unassigned',
    ].join(' · ');
  }
  const count = lookup(data).assigned.get(row.id) ?? 0;
  return `${row.email} · ${row.role === 'admin' ? 'Admin' : 'User'} · ${count}\u00a0assigned\u00a0${count === 1 ? 'task' : 'tasks'}`;
}

export function deploymentState(row) {
  return [statusLabel(row.status), row.installed_version]
    .filter(Boolean)
    .join(' · ');
}

export function recordList(
  entity,
  rows,
  selectedId,
  data,
  restoreId = selectedId,
  query = '',
) {
  if (!rows.length)
    return data[entity].length
      ? element('empty-search')
      : document.createDocumentFragment();
  const today = entity === 'maintenance' ? todayInSarajevo() : null;
  // Build the visible rows first. A replaced list detaches its last row and
  // cancels the outstanding batch, including during rapid search changes.
  const batchSize = 16;
  const renderRows = (batch) =>
    nodes(
      ...batch.map((row) => {
        const item = element('record-row');
        item.href = `#/${entity}/${row.id}`;
        item.classList.toggle('selected', row.id === selectedId);
        if (row.id === selectedId) item.setAttribute('aria-current', 'true');
        const symbol = item.querySelector('.app-symbol');
        if (entity === 'users') {
          symbol.className = 'avatar';
          symbol.textContent = Array.from(row.name.trim())[0]?.toUpperCase();
        } else
          symbol.append(
            icon(
              entity === 'maintenance' && row.status === 'completed'
                ? 'check'
                : entity,
            ),
          );
        text(item, 'strong', recordName(entity, row, data));
        const subtitle = item.querySelector('.record-name > span');
        subtitle.textContent = recordSubtitle(entity, row, data);
        if (entity === 'deployments') {
          const state = document.createElement('span');
          state.textContent = deploymentState(row);
          if (query && state.textContent.toLowerCase().includes(query))
            subtitle.before(state);
          else subtitle.after(state);
        }
        if (
          entity === 'applications' &&
          query &&
          row.github_repo?.toLowerCase().includes(query)
        )
          subtitle.textContent = row.github_owner + '/' + row.github_repo;
        if (today) subtitle.before(taskContext(row, data));
        if (today && isOverdue(row, today)) {
          const warning = document.createElement('span');
          warning.className = 'late';
          warning.textContent = 'Overdue';
          subtitle.prepend(warning, ' · ');
        }
        return item;
      }),
    );
  // Returning from a detail page needs the originating link for focus now.
  const through = restoreId
    ? Math.max(batchSize, rows.findIndex((row) => row.id === restoreId) + 1)
    : batchSize;
  const result = renderRows(rows.slice(0, through));
  function schedule(last, start) {
    if (start >= rows.length) return;
    requestAnimationFrame(() => {
      if (!last.isConnected) return;
      const next = renderRows(rows.slice(start, start + batchSize));
      const tail = next.lastElementChild;
      last.after(next);
      schedule(tail, start + batchSize);
    });
  }
  schedule(result.lastElementChild, through);
  return result;
}

export function workspace(
  entity,
  rows,
  selected,
  data,
  user,
  detail,
  state = {},
) {
  const definition = entities[entity];
  const root = element('workspace-view');
  root.classList.toggle('has-selection', Boolean(state.hasSelection));
  root
    .querySelector('.record-index')
    .setAttribute('aria-label', `${definition.label} index`);
  text(root, 'h1', definition.label);
  const add = root.querySelector('[data-add]');
  const noTarget =
    entity === 'maintenance' &&
    !data.servers.length &&
    !data.deployments.length;
  if (!noTarget && (user.role === 'admin' || entity === 'maintenance')) {
    add.href = `#/${entity}/new`;
    text(
      add,
      '[data-label]',
      entity === 'maintenance' && !data.maintenance.length
        ? 'Create first task'
        : `Add ${definition.singular}`,
    );
  } else add.remove();
  const search = root.querySelector('input[type="search"]');
  search.placeholder = 'Search…';
  search.setAttribute('aria-label', `Search ${definition.label.toLowerCase()}`);
  search.value = state.search || '';
  root
    .querySelector('.record-list')
    .append(
      recordList(
        entity,
        rows,
        selected?.id,
        data,
        state.restoreId,
        state.search?.trim().toLowerCase(),
      ),
    );
  const scopes = root.querySelector('.task-filters');
  if (entity !== 'maintenance') scopes.remove();
  else
    for (const button of scopes.children)
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.scope === (state.scope || 'all')),
      );
  const filter = root.querySelector('.index-filter');
  if (['deployments', 'maintenance'].includes(entity)) {
    const statuses =
      entity === 'deployments'
        ? ['running', 'stopped', 'planned']
        : ['open', 'in_progress', 'completed'];
    const select = filter.querySelector('select');
    statuses.forEach((value) =>
      select.append(new Option(statusLabel(value), value)),
    );
    select.value = state.filter || '';
  } else {
    filter.remove();
    root.querySelector('.filter-toggle').remove();
  }
  if (!data[entity].length) {
    root
      .querySelectorAll('.index-search,#index-options')
      .forEach((node) => node.remove());
    root
      .querySelector('.record-list')
      .append(emptyInventory(entity, data, user));
  }
  const article = root.querySelector('.record-detail');
  article.classList.toggle('editing', Boolean(state.editing));
  const back = article.querySelector('.back-to-list');
  const source = state.source?.split(':')[0];
  back.href = source
    ? detail.querySelector('[data-cancel]').href
    : '#/' + entity;
  const destination = source || definition.label.toLowerCase();
  back.setAttribute('aria-label', 'Back to ' + destination);
  text(back, '[data-label]', 'Back');
  text(back, '[data-destination]', ' to ' + destination);
  article.append(detail);
  return root;
}

export function fields(pairs) {
  const list = element('record-fields');
  pairs.forEach(([label, value]) => {
    const row = element('record-field');
    text(row, 'dt', label);
    row.querySelector('dd').append(value ?? '');
    list.append(row);
  });
  return list;
}
export function detailHeader(title, subtitle, actions = null) {
  const heading = element('detail-header');
  text(heading, 'h2', title);
  heading.querySelector('h2').tabIndex = -1;
  text(heading, '.subtitle', subtitle);
  if (actions) heading.querySelector('.heading-actions').append(actions);
  return heading;
}
export function adminActions(entity, row, user) {
  return user.role === 'admin'
    ? actionLink(
        `Edit ${entities[entity].singular}`,
        `#/${entity}/${row.id}/edit`,
        'edit',
      )
    : null;
}
export function deleteAction(entity, row, user) {
  if (user.role !== 'admin') return null;
  const footer = element('delete-action');
  const button = footer.querySelector('button');
  button.dataset.entity = entity;
  button.dataset.id = row.id;
  button.textContent = `Delete ${entities[entity].singular}`;
  return footer;
}
export function notes(value) {
  const section = element('notes-section');
  text(section, 'p', value || 'No notes yet.');
  return section;
}

function tableSection(title, headers, rows, emptyMessage) {
  const section = element('table-section');
  text(section, 'h3', title);
  if (!rows.length) {
    section.querySelector('.table-scroll').remove();
    const message = element('paragraph');
    message.className = 'muted';
    message.textContent = emptyMessage;
    section.append(message);
    return section;
  }
  const table = section.querySelector('table');
  table.setAttribute('role', 'table');
  table.setAttribute('aria-label', title);
  for (const group of table.querySelectorAll('thead,tbody'))
    group.setAttribute('role', 'rowgroup');
  const heading = section.querySelector('thead tr');
  heading.setAttribute('role', 'row');
  headers.forEach((label) => {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.setAttribute('role', 'columnheader');
    cell.textContent = label;
    heading.append(cell);
  });
  rows.forEach((values) => {
    const row = document.createElement('tr');
    row.setAttribute('role', 'row');
    values.forEach((value) => {
      const cell = document.createElement('td');
      cell.setAttribute('role', 'cell');
      cell.dataset.label = headers[row.children.length];
      cell.append(value ?? '');
      row.append(cell);
    });
    section.querySelector('tbody').append(row);
  });
  return section;
}
function deploymentLink(row) {
  const destination = link('#/deployments/' + row.id, row.label);
  destination.setAttribute('aria-label', 'View deployment ' + row.label);
  destination.append(icon('arrow'));
  return destination;
}

export function relatedDeployments(rows, data, onServer) {
  return tableSection(
    rows.some((row) => row.status === 'planned')
      ? 'Deployments'
      : onServer
        ? 'Installed applications'
        : 'Installed instances',
    [
      onServer ? 'Application' : 'Server',
      'Deployment',
      'Installed',
      'Recorded status',
    ],
    rows.map((row) => [
      onServer
        ? link(
            `#/applications/${row.application_id}`,
            recordName('deployments', row, data),
          )
        : link(
            `#/servers/${row.server_id}`,
            data.servers.find((server) => server.id === row.server_id)?.name,
          ),
      deploymentLink(row),
      versionValue(row.installed_version),
      statusLabel(row.status),
    ]),
    'No deployments recorded.',
  );
}
export function maintenanceTable(rows, data, target) {
  const today = todayInSarajevo();
  const section = tableSection(
    'Maintenance',
    ['Task', 'Due', 'Assigned'],
    rows.map((row) => [
      nodes(
        link(`#/maintenance/${row.id}`, row.title),
        target?.startsWith('deployment:') ? null : taskContext(row, data),
        statusBadge(row.status),
      ),
      dueLabel(row, today),
      data.users.find((user) => user.id === row.assigned_user_id)?.name ||
        'Unassigned',
    ]),
    'No maintenance recorded for this item.',
  );
  if (target?.startsWith('deployment:')) {
    const heading = section.querySelector('h3');
    const actions = document.createElement('div');
    actions.className = 'release-heading';
    heading.replaceWith(actions);
    actions.append(
      heading,
      actionLink('Add task', '#/maintenance/new/' + target, 'plus'),
    );
  }
  section.querySelectorAll('tbody tr').forEach((row, index) => {
    row.children[1].classList.toggle('late', isOverdue(rows[index], today));
  });
  return section;
}

function emptyInventory(entity, data, user) {
  const empty = element('empty-inventory');
  text(
    empty,
    'h2',
    entity === 'maintenance'
      ? 'No maintenance tasks yet'
      : `No ${entities[entity].label.toLowerCase()} yet`,
  );
  let message =
    user.role === 'admin'
      ? `Add the first ${entities[entity].singular}.`
      : 'An admin can add inventory records.';
  if (entity === 'maintenance') {
    message =
      data.servers.length || data.deployments.length
        ? 'Create your first task for a server or deployment.'
        : user.role === 'admin'
          ? 'Add a server before creating a task.'
          : 'An admin needs to add a server before you can create a task.';
    if (!data.servers.length && user.role === 'admin')
      empty.append(actionLink('Add server', '#/servers/new', 'plus'));
  }
  text(empty, 'p', message);
  return empty;
}
export function inventoryDetail(entity, row, data, user) {
  if (!row) return emptyInventory(entity, data, user);
  if (entity === 'deployments') return deploymentDetail(row, data, user);
  if (entity === 'maintenance') return taskDetail(row, data, user);
  if (entity === 'users') return userDetail(row, data, user);
  let body;
  if (entity === 'servers') {
    const tasks = data.maintenance.filter(
      (item) =>
        item.server_id === row.id ||
        data.deployments.some(
          (deployment) =>
            deployment.id === item.deployment_id &&
            deployment.server_id === row.id,
        ),
    );
    const hardware = element('specifications');
    hardware.append(
      fields([
        ['CPU model', row.cpu_model ?? 'Unknown'],
        ['CPU cores', row.cpu_cores ?? 'Unknown'],
        ['RAM', row.ram_mib ? row.ram_mib + ' MiB' : 'Unknown'],
        ['Storage', row.storage_gib ? row.storage_gib + ' GiB' : 'Unknown'],
      ]),
    );
    body = nodes(
      fields([
        ['Purpose', row.purpose],
        [
          'Operating system',
          nodes(
            row.operating_system ?? 'Unknown',
            row.os_version ? ' ' : '',
            row.os_version ? versionValue(row.os_version) : null,
          ),
        ],
      ]),
      hardware,
      relatedDeployments(
        data.deployments.filter((item) => item.server_id === row.id),
        data,
        true,
      ),
      maintenanceTable(tasks, data, 'server:' + row.id),
    );
  } else {
    let repository = 'Not linked';
    if (row.github_owner) {
      repository = link(
        `https://github.com/${encodeURIComponent(row.github_owner)}/${encodeURIComponent(row.github_repo)}`,
        `${row.github_owner}/${row.github_repo}`,
        true,
      );
      repository.append(' ', icon('external'));
    }
    body = nodes(
      fields([['Repository', repository]]),
      upstreamContainer(row),
      relatedDeployments(
        data.deployments.filter((item) => item.application_id === row.id),
        data,
        false,
      ),
    );
  }
  const header = detailHeader(
    row.name,
    entity === 'servers' ? row.hostname : row.description,
    adminActions(entity, row, user),
  );
  if (entity === 'servers') {
    header.querySelector('.subtitle').setAttribute('data-hostname', '');
    header
      .querySelector('.heading-actions')
      .prepend(
        actionLink('Add task', '#/maintenance/new/server:' + row.id, 'plus'),
      );
  }
  return nodes(
    header,
    body,
    notes(row.notes),
    entity === 'servers' ? timestamps(row) : null,
    deleteAction(entity, row, user),
  );
}

function timestamps(row) {
  const dates = fields(
    [
      ['Created', row.created_at],
      ['Last updated', row.updated_at],
    ].map(([label, time]) => [label, time ? timeLabel(time) : 'Unknown']),
  );
  dates.classList.add('record-dates');
  return dates;
}
function formField(field, row, data, user) {
  const kind =
    field.type === 'textarea'
      ? 'textarea'
      : field.type === 'select'
        ? 'select'
        : 'text';
  const label = element(`field-${kind}`);
  const control = label.querySelector('input, select, textarea');
  const value = row[field.name] ?? '';
  label.htmlFor = `field-${field.name}`;
  text(
    label,
    '[data-label]',
    field.label + (field.required ? ' (required)' : ''),
  );
  const hint = label.querySelector('.field-hint');
  if (field.hint) {
    hint.hidden = false;
    hint.textContent = field.hint;
  }
  control.id = label.htmlFor;
  control.name = field.name;
  control.required = Boolean(field.required);
  if (field.type === 'select') {
    const options =
      typeof field.options === 'function'
        ? field.options(data, user, row)
        : field.options;
    options.forEach(([key, title]) =>
      control.append(
        new Option(
          field.name === 'status' ? statusLabel(key) : title,
          String(key),
        ),
      ),
    );
    if (options.some(([key]) => String(key) === String(value)))
      control.value = String(value);
    if (field.name === 'target' || field.name === 'assigned_user_id') {
      const summary = document.createElement('span');
      summary.id = control.id + '-summary';
      summary.className = 'selection-summary';
      const picker = document.createElement('span');
      picker.className = 'selection-picker';
      const title = label.querySelector('[data-label]');
      title.id = control.id + '-title';
      control.setAttribute('aria-labelledby', title.id);
      control.setAttribute('aria-describedby', summary.id);
      control.replaceWith(picker);
      picker.append(summary, icon('arrow'), control);
    }
  } else {
    if (kind === 'text') control.type = field.type || 'text';
    if (field.type === 'number') {
      control.min = 1;
      control.max = field.max;
      control.step = 1;
    } else if (field.max) control.maxLength = field.max;
    if (field.min) control.minLength = field.min;
    control.value = field.type === 'password' ? '' : value;
    if (field.type === 'password')
      control.autocomplete =
        field.name === 'current_password' ? 'current-password' : 'new-password';
  }
  return label;
}
export function editForm(entity, row, data, user, isNew) {
  const definition = entities[entity];
  if (entity === 'maintenance' && !isNew)
    row = {
      ...row,
      target: `${row.server_id ? 'server' : 'deployment'}:${row.server_id || row.deployment_id}`,
    };
  const form = element('entity-form');
  form.dataset.entity = entity;
  if (entity === 'maintenance' && !isNew && user.role !== 'admin') {
    const context = fields([
      ['Related to', taskTarget(row, data)],
      ['Due', dueLabel(row, todayInSarajevo())],
    ]);
    context.classList.add('full-width', 'task-edit-context');
    form.prepend(context);
  }
  if (!isNew) form.dataset.id = row.id;
  const visibleFields = definition.fields.filter(
    (field) =>
      (!field.adminOnly || user.role === 'admin') &&
      (!field.editOnly || !isNew) &&
      (!field.userReadOnly || user.role === 'admin' || isNew) &&
      (!field.hideOnRegularCreate || user.role === 'admin' || !isNew),
  );
  form.querySelector('[data-fields]').replaceWith(
    ...visibleFields.map((field) =>
      formField(
        {
          ...field,
          hint: isNew && field.createHint ? field.createHint : field.hint,
          required: field.required || (field.requiredOnCreate && isNew),
        },
        row,
        data,
        user,
      ),
    ),
  );
  text(
    form,
    '[type="submit"]',
    `${isNew ? 'Create' : 'Save'} ${definition.singular}`,
  );
  form.querySelector('[data-cancel]').href =
    isNew && row.target
      ? '#/' + row.target.replace(':', 's/')
      : `#/${entity}${isNew ? '' : `/${row.id}`}`;
  return nodes(
    detailHeader(
      `${isNew ? 'Add' : 'Edit'} ${definition.singular}`,
      isNew
        ? {
            servers:
              'Enter the hostname or IP address and describe what the server runs.',
            applications:
              'Describe the application and optionally link its GitHub repository.',
            deployments:
              'Choose an application, a server and a label for this instance.',
            maintenance:
              'Give the task a title and choose a server or deployment.',
            users: 'Set a temporary password for the new account.',
          }[entity]
        : recordName(entity, row, data),
    ),
    form,
  );
}
export function deleteDialog(entity, row, data) {
  const dialog = element('delete-dialog-view');
  text(dialog, 'h2', `Delete ${entities[entity].singular}?`);
  const name = recordName(entity, row, data);
  text(
    dialog,
    '[data-record-name]',
    entity === 'deployments'
      ? name + ' · ' + recordSubtitle(entity, row, data)
      : entity === 'users'
        ? name + ' · ' + row.email
        : name,
  );
  const rule = dialog.querySelector('[data-deletion-rule]');
  const dependencies = [];
  function addDependencies(kind, key) {
    const rows = data[kind].filter((item) => item[key] === row.id);
    if (!rows.length) return;
    const label = entities[kind].singular;
    dependencies.push(
      rows.length + ' ' + label + (rows.length === 1 ? '' : 's'),
    );
    for (const item of rows) {
      const entry = document.createElement('li');
      const title = recordName(kind, item, data);
      entry.append(
        link(
          '#/' + kind + '/' + item.id,
          kind === 'deployments'
            ? title + ' · ' + recordSubtitle(kind, item, data)
            : title,
        ),
      );
      dialog.querySelector('ul').append(entry);
    }
  }
  if (entity === 'applications')
    addDependencies('deployments', 'application_id');
  if (entity === 'servers') {
    addDependencies('deployments', 'server_id');
    addDependencies('maintenance', 'server_id');
  }
  if (entity === 'deployments') addDependencies('maintenance', 'deployment_id');
  if (dependencies.length) {
    text(dialog, 'h2', 'Cannot delete ' + entities[entity].singular);
    dialog.querySelectorAll('[data-question]').forEach((node) => node.remove());
    rule.textContent =
      'is linked to ' +
      dependencies.join(' and ') +
      '. Move or remove them first.';
    dialog.querySelector('[data-action=confirm-delete]').remove();
    text(dialog, '[data-action=cancel-delete]', 'Close');
    return dialog;
  }
  rule.textContent = {
    users: 'Their assigned tasks will become unassigned.',
    maintenance: 'This permanently removes the task and its outcome.',
    deployments:
      'This removes only the inventory entry. Software on the server is unchanged.',
    applications:
      'This removes the application and its repository link from the ledger.',
    servers:
      'This removes the server’s inventory entry and recorded specifications.',
  }[entity];
  const confirm = dialog.querySelector('[data-action="confirm-delete"]');
  dialog.querySelector('[data-confirm]').hidden = entity !== 'users';
  confirm.dataset.entity = entity;
  confirm.dataset.id = row.id;
  confirm.textContent = `Delete ${entities[entity].singular}`;
  return dialog;
}

export function deploymentDetail(row, data, user) {
  const application = data.applications.find(
    (item) => item.id === row.application_id,
  );
  const server = data.servers.find((item) => item.id === row.server_id);
  const tasks = data.maintenance.filter(
    (item) => item.deployment_id === row.id,
  );
  let safeUrl = '';
  try {
    safeUrl = httpUrl(row.url);
  } catch {
    /* Keep unsafe saved links inert. */
  }
  const external = safeUrl
    ? actionLink('Open interface', row.url, 'external', true)
    : null;
  const metadata = fields([
    ['Server', link(`#/servers/${row.server_id}`, server.name)],
    ['Recorded status', statusLabel(row.status)],
    [
      'Deployment date',
      row.deployed_on ? dateLabel(row.deployed_on) : 'Not recorded',
    ],
    [
      'Interface',
      safeUrl ? link(safeUrl, new URL(safeUrl).host, true) : 'Not recorded',
    ],
  ]);
  const body = view('deployment-detail');
  body
    .querySelector('[data-detail-panel="record"]')
    .append(
      upstreamContainer(application, row.installed_version ?? ''),
      metadata,
      notes(row.notes),
      timestamps(row),
    );
  body
    .querySelector('[data-detail-panel="maintenance"]')
    .append(maintenanceTable(tasks, data, 'deployment:' + row.id));
  return nodes(
    detailHeader(
      application.name,
      `${row.label} on ${server.name}`,
      nodes(external, adminActions('deployments', row, user)),
    ),
    body,
    deleteAction('deployments', row, user),
  );
}
export function taskTargetName(row, data) {
  const { servers, deployments } = lookup(data);
  if (row.server_id)
    return servers.get(row.server_id)?.name || 'Unknown server';
  const deployment = deployments.get(row.deployment_id);
  if (!deployment) return 'Unknown deployment';
  const server = servers.get(deployment.server_id);
  return `${recordName('deployments', deployment, data)} / ${deployment.label} on ${server?.name || 'Unknown server'}`;
}

function taskContext(row, data) {
  const context = element('task-table-target');
  context.textContent = taskTargetName(row, data);
  return context;
}
export function taskTarget(row, data) {
  const href = row.server_id
    ? '#/servers/' + row.server_id
    : '#/deployments/' + row.deployment_id;
  return link(href, taskTargetName(row, data));
}
function statusBadge(status) {
  const badge = element('status-badge');
  badge.classList.add('status-' + status);
  badge.textContent = statusLabel(status);
  if (status === 'completed') badge.prepend(icon('check'));
  return badge;
}
export function taskDetail(row, data, user) {
  const editable = user.role === 'admin' || row.assigned_user_id === user.id;
  const actions = editable
    ? actionLink('Edit task', `#/maintenance/${row.id}/edit`, 'edit')
    : null;
  const badge = statusBadge(row.status);
  const today = todayInSarajevo();
  const overdue = isOverdue(row, today);
  const due = overdue ? element('status-badge') : null;
  if (overdue) {
    due.classList.add('overdue');
    due.textContent = dueLabel(row, today);
  }
  const body = view('task-detail');
  text(body, '[data-description]', row.description || 'No description yet.');
  text(body, '[data-outcome]', row.outcome || 'No outcome recorded.');
  if (row.completed_at) {
    const completed = body.querySelector('[data-completed]');
    completed.hidden = false;
    completed.textContent = `Completed ${dateLabel(row.completed_at)}`;
  }
  body.querySelector('[data-read-only]').hidden = editable;
  return nodes(
    detailHeader(row.title, 'Maintenance task', actions),
    fields([
      ['Related to', taskTarget(row, data)],
      [
        'Assigned',
        data.users.find((item) => item.id === row.assigned_user_id)?.name ||
          'Unassigned',
      ],
      ['Status', badge],
      ['Due', due || dueLabel(row, today)],
    ]),
    body,
    deleteAction('maintenance', row, user),
  );
}
export function userDetail(row, data, user) {
  const tasks = data.maintenance.filter(
    (task) => task.assigned_user_id === row.id,
  );
  return nodes(
    detailHeader(
      row.name,
      row.email,
      row.id === user.id
        ? actionLink('Your account', '#/account', 'account')
        : adminActions('users', row, user),
    ),
    fields([
      ['Role', row.role === 'admin' ? 'Admin' : 'Regular user'],
      ['Assigned tasks', tasks.length],
    ]),
    maintenanceTable(tasks, data),
    element('user-note'),
    row.id === user.id ? null : deleteAction('users', row, user),
  );
}
