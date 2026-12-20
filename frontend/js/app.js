import { loadTemplates } from './services/template-service.js';
import { token } from './services/api-service.js';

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

// Start the public page without downloading the workspace's controllers or
// templates. Hand routing over once, on first entry to the rest of the app.
let attempt = 0;
async function boot() {
  const id = ++attempt;
  const route = location.hash.replace(/^#\/?/, '');
  const home = !token() && route.match(/^(?:home(?:\/(demo|guide|faq)?)?)?$/);
  app.setAttribute('aria-busy', 'true');
  error.hidden = true;
  loading.hidden = false;
  retry.hidden = true;
  loading.classList.toggle('landing-placeholder', Boolean(home));
  if (!home && !startup.isConnected) app.replaceChildren(startup);
  try {
    if (home) {
      if (
        !document.querySelector('link[href="frontend/assets/homelab.webp"]')
      ) {
        const hint = document.createElement('link');
        hint.rel = 'preload';
        hint.as = 'image';
        hint.href = 'frontend/assets/homelab.webp';
        document.head.append(hint);
      }
      const [{ openLanding }] = await Promise.all([
        import('./controllers/landing.js'),
        loadTemplates('landing'),
      ]);
      if (id !== attempt) return;
      openLanding(app, false, home[1]);
    } else {
      const [{ start }] = await Promise.all([
        import('./controllers/app-controller.js'),
        loadTemplates(),
      ]);
      if (id !== attempt) return;
      window.removeEventListener('hashchange', boot);
      start();
    }
  } catch {
    if (id !== attempt) return;
    app.replaceChildren(startup);
    loading.hidden = true;
    error.hidden = false;
    retry.hidden = false;
    retry.focus();
  }
  app.setAttribute('aria-busy', 'false');
}
window.addEventListener('hashchange', boot);
retry.addEventListener('click', boot);
boot();
