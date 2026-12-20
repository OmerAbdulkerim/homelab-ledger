import { animateOnce } from '../views/ui.js';
import { setupMenu } from './menu.js';
import { landingView, showExample } from '../views/landing.js';

let visited = false;

function visit(page, section, smooth) {
  const target = page.querySelector(section ? '#' + section : '#main');
  if (section || smooth) target.focus({ preventScroll: true });
  const behavior =
    smooth &&
    document.documentElement.hasAttribute('data-pointer') &&
    matchMedia('(prefers-reduced-motion: no-preference)').matches
      ? 'smooth'
      : 'instant';
  if (section) target.scrollIntoView({ behavior, block: 'start' });
  else window.scrollTo({ top: 0, behavior });
}

function setupNavigation(page) {
  const toggle = page.querySelector('.landing-menu');
  setupMenu(toggle);
  page.addEventListener('click', (event) => {
    // A repeated fragment does not dispatch hashchange.
    const link = event.target.closest('a');
    if (link?.hash === location.hash && link.hash.startsWith('#/home')) {
      event.preventDefault();
      visit(page, link.hash.split('/')[2], true);
    }
  });
}

function setupDemo(page) {
  let tab = 'servers',
    selected = 0;
  const completed = new Set();
  showExample(page, tab, selected, completed);
  page.querySelector('#demo').addEventListener('click', (event) => {
    const control = event.target.closest('button');
    if (!control) return;
    const { demoTab, example } = control.dataset;
    const toggle = control.hasAttribute('data-toggle-task');
    if (demoTab) {
      if (tab === demoTab) return;
      tab = demoTab;
    } else if (example !== undefined) {
      if (selected === Number(example)) return;
      selected = Number(example);
    } else if (toggle) {
      if (completed.has(selected)) completed.delete(selected);
      else completed.add(selected);
    } else if (control.closest('.demo-apps')) tab = 'deployments';
    else if (control.hasAttribute('data-demo-task')) tab = 'tasks';
    else return;
    const animate =
      event.detail > 0 &&
      matchMedia('(prefers-reduced-motion: no-preference)').matches;
    const motion = toggle
      ? completed.has(selected)
        ? 'complete'
        : 'reopen'
      : 'record';
    showExample(page, tab, selected, completed, animate && motion);
    const target = control.isConnected
      ? control
      : page.querySelector('.demo-detail h3');
    if (target !== control) target.focus({ preventScroll: true });
    const rect = target.getBoundingClientRect();
    if (rect.top < 6 || rect.bottom > innerHeight - 6)
      target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });
}

export function openLanding(app, signedIn, section) {
  let page = app.querySelector('.landing');
  const existing = Boolean(page);
  if (!page) {
    page = landingView(signedIn);
    // Skip the introduction for deep links and keyboard navigation.
    const intro =
      !visited &&
      !section &&
      !app.querySelector('.auth-page, .app-header') &&
      matchMedia('(prefers-reduced-motion: no-preference)').matches;
    visited = true;
    if (intro) page.classList.add('landing-intro');
    setupDemo(page);
    app.replaceChildren(page);
    setupNavigation(page);
    if (intro) {
      const demo = page.querySelector('#demo');
      if (demo.getBoundingClientRect().top < innerHeight)
        demo.classList.add('demo-intro');
      const image = page.querySelector('.hero-art img');
      const reveal = () => {
        if (
          image.getBoundingClientRect().bottom > 0 &&
          matchMedia('(prefers-reduced-motion: no-preference)').matches
        )
          animateOnce(image, 'art-ready');
      };
      // Remove the entrance even if a motion preference change cancels it.
      const effects = page
        .getAnimations({ subtree: true })
        .filter((effect) => effect.animationName === 'landing-enter');
      Promise.allSettled(effects.map((effect) => effect.finished)).then(() =>
        page.classList.remove('landing-intro'),
      );
      if (image.complete) reveal();
      else image.addEventListener('load', reveal, { once: true });
    }
  }
  document.title = 'Homelab Ledger · Servers, deployments and maintenance';
  visit(page, section, existing);
}
