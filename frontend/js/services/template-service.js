// Templates are static assets loaded once before routing.
const files = [
  'shell.html',
  'login.html',
  'register.html',
  'overview.html',
  'account.html',
  'entity-list.html',
  'entity-form.html',
  'entity-detail.html',
  'delete-dialog.html',
];
const templates = new Map();
const loading = new Map();

async function loadFile(file) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(
      new URL(`../../views/${file}`, import.meta.url),
      { signal: controller.signal },
    );
    if (!response.ok) throw new Error('A view template could not be loaded.');
    const page = new DOMParser().parseFromString(
      await response.text(),
      'text/html',
    );
    const entries = [...page.querySelectorAll('template[id]')];
    if (!entries.length) throw new Error('A view file contains no templates.');
    return entries;
  } finally {
    clearTimeout(timeout);
  }
}

function loadGroup(name, paths) {
  if (!loading.has(name)) {
    const pending = Promise.all(paths.map(loadFile))
      .then((groups) => {
        const complete = new Map();
        for (const template of groups.flat()) {
          if (templates.has(template.id) || complete.has(template.id))
            throw new Error('Duplicate view template ID.');
          complete.set(template.id, template);
        }
        // Publish a complete group at once. Other groups survive a failed load.
        complete.forEach((template, id) => templates.set(id, template));
      })
      .catch((error) => {
        loading.delete(name);
        throw error;
      });
    loading.set(name, pending);
  }
  return loading.get(name);
}

export function loadTemplates(scope = 'all') {
  const landing = loadGroup('landing', ['landing.html']);
  if (scope === 'landing') return landing;
  return Promise.all([landing, loadGroup('workspace', files)]);
}

export function cloneTemplate(id) {
  const template = templates.get(id);
  if (!template) throw new Error(`Unknown view template: ${id}`);
  return document.importNode(template.content, true);
}
