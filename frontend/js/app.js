import { loadTemplates } from './services/template-service.js';
import { start } from './controllers/app-controller.js';

const app = document.querySelector('#app');
const startup = document.querySelector('[data-startup-state]');
const retry = document.querySelector('#retry-templates');
const error = startup.querySelector('[role="alert"]');
const loading = startup.querySelector('[data-loading]');

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  const main = document.querySelector('#main');
  main?.classList.add('skip-target');
  main?.focus();
});
document.addEventListener(
  'pointerdown',
  () => {
    document.documentElement.dataset.pointer = '';
  },
  true,
);
document.addEventListener(
  'keydown',
  () => {
    delete document.documentElement.dataset.pointer;
  },
  true,
);

async function boot() {
  app.setAttribute('aria-busy', 'true');
  error.hidden = true;
  loading.hidden = false;
  retry.hidden = true;
  try {
    await loadTemplates();
  } catch {
    loading.hidden = true;
    error.hidden = false;
    retry.hidden = false;
    app.setAttribute('aria-busy', 'false');
    return;
  }
  start();
  app.setAttribute('aria-busy', 'false');
}
retry.addEventListener('click', boot);
boot();
