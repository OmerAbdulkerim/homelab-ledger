import { animateOnce, element, icon, text } from './ui.js';

// Public examples only. Each server, deployment and maintenance record belongs
// to the same walkthrough. Nothing here comes from the signed-in ledger.
const examples = [
  {
    server: 'atlas',
    cores: 8,
    ram: 32,
    storage: '4 TiB',
    system: 'Ubuntu Server 24.04',
    purpose: 'Photos and videos',
    app: 'Immich',
    label: 'production',
    installed: 'v1.118.2',
    latest: 'v1.119.0',
    task: 'Verify photo backups',
    due: '12 Jun',
    owner: 'Mina',
    note: 'Restore a photo from the most recent backup and check the original file.',
    outcome: 'Restored the original photo and verified its checksum.',
  },
  {
    server: 'beacon',
    cores: 4,
    ram: 16,
    storage: '512 GiB',
    system: 'Debian 12',
    purpose: 'Developer tools',
    app: 'Gitea',
    label: 'production',
    installed: 'v1.22.3',
    latest: 'v1.22.3',
    task: 'Test repository recovery',
    due: '16 Jun',
    owner: 'Omer',
    note: 'Restore a repository on a spare machine and check the commit history.',
    outcome: 'Cloned the restored repository and verified the latest commit.',
  },
  {
    server: 'cedar',
    cores: 4,
    ram: 8,
    storage: '2 TiB',
    system: 'Ubuntu Server 24.04',
    purpose: 'Document archive',
    app: 'Paperless-ngx',
    label: 'staging',
    installed: 'v2.12.0',
    latest: 'v2.13.0',
    task: 'Review release notes',
    due: '21 Jun',
    owner: 'Mina',
    note: 'Check the release notes for database migration requirements.',
    outcome: 'Reviewed the migration steps and scheduled a database backup.',
  },
];

export function landingView(signedIn) {
  const page = element('landing-view');
  if (signedIn) {
    page.querySelectorAll('.landing-login').forEach((link) => link.remove());
    for (const link of page.querySelectorAll('[data-start]')) {
      link.href = '#/overview';
      text(
        link,
        'span',
        link.closest('header') ? 'Open app' : 'Open workspace',
      );
    }
  }
  return page;
}

function updateDetail(detail, tab, record, done, motion) {
  // Preserve the active control. Only values that actually changed should fade.
  const changed = [];
  function set(selector, value) {
    const node = detail.querySelector(selector);
    if (node.textContent === value) return;
    node.textContent = value;
    changed.push(node);
  }
  if (tab === 'servers') {
    set('h3', record.server);
    set('p', record.system + ' · ' + record.purpose);
    set('[data-cpu]', record.cores + ' cores');
    set('[data-ram]', record.ram + ' GiB');
    set('[data-storage]', record.storage);
    set('.demo-apps strong', record.app);
    set('.deployment-label', record.label);
    set('code', record.installed);
    detail
      .querySelector('.demo-apps button')
      .setAttribute(
        'aria-label',
        `View deployment: ${record.app}, ${record.label}, ${record.installed}`,
      );
  } else if (tab === 'deployments') {
    set('h3', record.app);
    set('p', record.label + ' on ' + record.server);
    set('[data-demo-installed]', record.installed);
    set('[data-demo-latest]', record.latest);
  } else {
    set('h3', record.task);
    set('p', record.app + ' / ' + record.label + ' on ' + record.server);
    set('[data-owner]', 'Assigned to ' + record.owner);
    set('[data-due]', 'Due ' + record.due);
    set('h4', done ? 'Example outcome' : 'Description');
    set('[data-note]', done ? record.outcome : record.note);
    const badge = detail.querySelector('.status-badge');
    if (badge.textContent !== (done ? 'Completed' : 'Open')) {
      badge.classList.toggle('status-completed', done);
      badge.classList.toggle('status-open', !done);
      badge.replaceChildren();
      if (done) {
        const check = icon('check');
        badge.append(check);
        if (motion === 'complete') animateOnce(check, 'completion-check');
      }
      badge.append(done ? 'Completed' : 'Open');
      text(
        detail,
        '[data-toggle-task]',
        done ? 'Reopen task' : 'Complete task',
      );
    }
  }
  if (!motion) return;
  for (const node of changed) {
    const from = { opacity: 0.45 };
    if (motion === 'record') from.transform = 'translateY(4px)';
    node.animate([from, { opacity: 1, transform: 'none' }], {
      duration: 150,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    });
  }
}

export function showExample(page, tab, selected, completed, motion) {
  for (const button of page.querySelectorAll('[data-demo-tab]')) {
    button.setAttribute('aria-pressed', String(button.dataset.demoTab === tab));
  }
  const index = page.querySelector('.demo-index');
  const panel = page.querySelector('.demo-detail');
  for (const effect of panel.getAnimations({ subtree: true })) {
    if (!effect.transitionProperty) effect.cancel();
  }
  if (index.dataset.showing !== tab) {
    const template = {
      servers: 'demo-server',
      deployments: 'demo-deployment',
      tasks: 'demo-maintenance',
    };
    panel.replaceChildren(element(template[tab]));
    index.dataset.showing = tab;
    index.replaceChildren(
      ...examples.map((row, i) => {
        const item = element('demo-record');
        item.dataset.example = i;
        item
          .querySelector('.demo-symbol')
          .append(icon(tab === 'tasks' ? 'maintenance' : tab));
        text(
          item,
          'strong',
          { servers: row.server, deployments: row.app, tasks: row.task }[tab],
        );
        text(
          item,
          'small',
          tab === 'servers'
            ? row.server + '.local'
            : row.label + ' on ' + row.server,
        );
        return item;
      }),
    );
  }
  for (const [i, button] of Array.from(index.children).entries()) {
    button.setAttribute('aria-pressed', String(i === selected));
    if (tab === 'tasks') {
      const done = completed.has(i);
      if (button.classList.contains('demo-done') !== done) {
        button.classList.toggle('demo-done', done);
        button
          .querySelector('.demo-symbol')
          .replaceChildren(icon(done ? 'check' : 'maintenance'));
        text(
          button,
          'small',
          done ? 'Completed' : examples[i].label + ' on ' + examples[i].server,
        );
      }
    }
  }
  updateDetail(panel, tab, examples[selected], completed.has(selected), motion);
}
