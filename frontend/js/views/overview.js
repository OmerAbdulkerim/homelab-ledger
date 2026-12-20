import { element, icon, text, versionValue } from './ui.js';
import {
  dateLabel,
  dueLabel,
  recordName,
  taskTarget,
  todayInSarajevo,
  isOverdue,
} from './inventory.js';

export function overviewView(data, user) {
  const pending = data.maintenance
    .filter((task) => task.status !== 'completed')
    .sort((a, b) => (a.due_on || '9999').localeCompare(b.due_on || '9999'));
  const today = todayInSarajevo();
  const names = new Map(data.users.map((row) => [row.id, row.name]));
  const byServer = new Map();
  for (const deployment of data.deployments) {
    const id = deployment.server_id;
    if (!byServer.has(id)) byServer.set(id, []);
    byServer.get(id).push(deployment);
  }
  const page = element('overview-view');
  text(
    page,
    '.page-intro',
    `${data.servers.length} servers · ${data.applications.length} applications · ${data.deployments.length} deployments`,
  );
  const work = page.querySelector('[data-maintenance]');
  if (!data.servers.length && !data.deployments.length)
    page.querySelector('.overview-heading .button').remove();
  const admin = user.role === 'admin';
  const mine = (task) => task.assigned_user_id === user.id;
  const assigned = admin ? pending : pending.filter(mine);
  const late = assigned.filter((task) => isOverdue(task, today)).length;
  const unassigned = pending.filter((task) => !task.assigned_user_id).length;
  if (!admin) {
    page.querySelector('[data-add-server]').remove();
    text(work, 'h2', 'My maintenance');
  }
  text(
    work,
    '[data-task-summary]',
    admin
      ? [
          pending.filter(mine).length + ' assigned to me',
          late + ' overdue',
          unassigned + ' unassigned',
        ].join(' · ')
      : [assigned.length + ' assigned to me', late + ' overdue'].join(' · '),
  );
  function appendWork(rows, label) {
    if (!rows.length) return;
    const heading = element('work-group');
    heading.textContent = label;
    work.append(heading);
    const list = element('work-list');
    rows.forEach((task) => {
      const item = element('work-item');
      item
        .querySelector('.task-info')
        .prepend(icon(task.deployment_id ? 'deployments' : 'servers'));
      const title = item.querySelector('.task-title');
      title.href = `#/maintenance/${task.id}`;
      title.textContent = task.title;
      item
        .querySelector('.task-context')
        .append(
          taskTarget(task, data),
          ` · ${mine(task) ? 'You' : names.get(task.assigned_user_id) || 'Unassigned'}`,
        );
      const due = item.querySelector('.task-due');
      const overdue = isOverdue(task, today);
      due.classList.toggle('overdue', overdue);
      due.textContent = overdue
        ? dateLabel(task.due_on)
        : dueLabel(task, today);
      if (overdue) due.setAttribute('aria-label', dueLabel(task, today));
      title.append(due);
      list.append(item);
    });
    work.append(list);
  }
  const preview = assigned.slice(0, 5);
  appendWork(
    preview.filter((task) => isOverdue(task, today)),
    'Overdue',
  );
  appendWork(
    preview.filter((task) => task.due_on && !isOverdue(task, today)),
    'Upcoming',
  );
  appendWork(
    preview.filter((task) => !task.due_on),
    'No due date',
  );
  if (!assigned.length)
    work.append(element(admin ? 'no-pending' : 'caught-up'));
  if (pending.length > preview.length) {
    const more = element('more-tasks');
    const others = pending.length - assigned.length;
    const extra = assigned.length - preview.length;
    const counts = [];
    if (extra)
      counts.push(
        admin ? extra + ' more pending' : extra + ' more assigned to me',
      );
    if (others)
      counts.push(
        others +
          (others === 1 ? ' other pending task' : ' other pending tasks'),
      );
    text(more, 'span', counts.join(' · '));
    work.append(more);
  }
  const index = page.querySelector('.server-index');
  if (!data.servers.length) index.append(element('no-servers'));
  data.servers.forEach((server) => {
    const summary = element('server-summary');
    summary.querySelector('a').href = `#/servers/${server.id}`;
    text(summary, 'strong', server.name);
    text(summary, '[data-hostname]', server.hostname);
    text(summary, 'p', server.purpose);
    const deployments = byServer.get(server.id) || [];
    const list = summary.querySelector('ul');
    if (!deployments.length) list.append(element('no-deployments'));
    deployments.forEach((row) => {
      const item = element('server-deployment');
      item.querySelector('a').href = `#/deployments/${row.id}`;
      text(item, '[data-name]', recordName('deployments', row, data));
      text(item, '.deployment-label', row.label);
      const version = item.querySelector('[data-version]');
      if (row.installed_version?.length > 14)
        item.classList.add('long-version');
      if (row.status === 'planned') version.append('Planned');
      if (row.status !== 'planned' || row.installed_version)
        version.append(
          row.status === 'planned' ? ' · ' : '',
          versionValue(row.installed_version),
        );
      list.append(item);
    });
    index.append(summary);
  });
  text(
    page,
    '[data-permissions]',
    user.role === 'admin'
      ? 'You have admin access to all inventory and maintenance records.'
      : 'You can read inventory, create maintenance tasks, and edit tasks assigned to you.',
  );
  return page;
}
