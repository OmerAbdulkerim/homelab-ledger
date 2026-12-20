import { element, text } from './ui.js';

export function authView(mode = 'login') {
  const page = element('auth-shell');
  const panel = element(mode === 'register' ? 'register-view' : 'login-view');
  page.querySelector('.auth-layout').append(panel);
  return page;
}

export function accountView(user) {
  const page = element('account-view');
  text(
    page,
    '.page-intro',
    `${user.role === 'admin' ? 'Admin' : 'Regular user'} · Email and password changes end all sessions.`,
  );
  page.querySelector('[name="name"]').value = user.name;
  page.querySelector('[name="email"]').value = user.email;
  if (user.must_change_password) {
    text(page, 'h1', 'Change your temporary password');
    text(
      page,
      '.page-intro',
      'All three fields are required. After changing your password, log in again.',
    );
    page.querySelector('.profile-fields').remove();
    page.querySelector('.sessions').remove();
    text(page, '[type=submit]', 'Change password');
    page.querySelectorAll('input').forEach((input) => (input.required = true));
    page.querySelector('a').remove();
  }
  return page;
}
