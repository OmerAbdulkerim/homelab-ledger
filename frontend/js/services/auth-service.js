import { store } from '../models/store.js';
import { request, setSession, token } from './api-service.js';
import { required, email, password, fieldError } from '../models/validation.js';

export const currentUser = () => store.user;
export function expiry() {
  if (!token()) return 0;
  try {
    const claims = JSON.parse(
      atob(token().split('.')[1].replaceAll('-', '+').replaceAll('_', '/')),
    );
    return Number(claims.exp) * 1000;
  } catch {
    return 0;
  }
}
export async function verify(isCurrent = () => true) {
  if (!token()) return null;
  const user = await request('/api/auth/me');
  if (isCurrent()) store.user = user;
  return user;
}
function checkedPassword(input) {
  if (input.password !== input.confirm_password)
    throw fieldError('confirm_password', 'Passwords must match.');
  return password(input.password);
}
async function signIn(action, data) {
  const session = await request('/api/auth/' + action, {
    method: 'POST',
    anonymous: true,
    data,
  });
  setSession(session.token);
  store.user = session.user;
}
export const login = (input) =>
  signIn('login', { email: email(input.email), password: input.password });
export const register = (input) =>
  signIn('register', {
    name: required(input.name, 'Name', 80),
    email: email(input.email),
    password: checkedPassword(input),
  });
export function logout() {
  setSession(null);
  store.user = null;
  store.data = null;
}
export const revoke = () =>
  request('/api/auth/logout-everywhere', { method: 'POST' });
export async function updateAccount(input, original) {
  const data = {};
  if (input.name !== undefined && input.name !== original.name)
    data.name = required(input.name, 'Name', 80);
  if (input.email !== undefined && input.email !== original.email)
    data.email = email(input.email);
  if (input.password || input.confirm_password)
    data.password = checkedPassword(input);
  if (!Object.keys(data).length)
    throw new Error('Change a profile field before saving.');
  if (data.password || data.email) {
    if (!input.current_password)
      throw fieldError(
        'current_password',
        'Enter your current password to confirm this change.',
      );
    data.current_password = input.current_password;
  }
  store.user = await request('/api/auth/me', {
    method: 'PATCH',
    data,
    version: original.row_version,
  });
  return Boolean(data.password || data.email);
}
