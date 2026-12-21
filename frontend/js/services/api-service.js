// Only same-origin ledger endpoints may receive a session token.
// Read storage only once so an old value cannot revive a logged-out session.
const key = 'ledger.session';
let currentToken;
try {
  currentToken = sessionStorage.getItem(key);
} catch {
  // A browser blocking storage can still sign in for this page's lifetime.
}
export const token = () => currentToken;
let session = new AbortController();
export function setSession(value) {
  session.abort();
  session = new AbortController();
  currentToken = value || undefined;
  try {
    sessionStorage.removeItem(key);
    if (value) sessionStorage.setItem(key, value);
  } catch {
    // Continue with the in-memory session when storage is unavailable.
  }
}

export async function request(
  path,
  { method = 'GET', data, version, anonymous = false } = {},
) {
  if (!path.startsWith('/api/') || path.includes('..'))
    throw new Error('Unknown API path.');
  const headers = { Accept: 'application/json' };
  if (!anonymous && token()) headers.Authorization = 'Bearer ' + token();
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  if (version !== undefined) headers['X-Record-Version'] = String(version);
  const active = session;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  active.signal.addEventListener('abort', cancel);
  const timeout = setTimeout(cancel, 15000);
  let response, body;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: JSON.stringify(data),
      redirect: 'error',
      signal: controller.signal,
      mode: 'same-origin',
    });
    if (response.ok) {
      body = await response.json();
      if (!body || typeof body !== 'object') throw new Error();
    } else {
      // An empty or non-JSON denial still has an authoritative HTTP status.
      body = (await response.json().catch(() => null)) ?? {};
    }
    if (active !== session) throw new Error();
  } catch {
    if (active !== session)
      throw new DOMException('Session ended', 'AbortError');
    throw Object.assign(
      new Error('Connection lost. Refresh before trying again.'),
      { offline: true },
    );
  } finally {
    clearTimeout(timeout);
    active.signal.removeEventListener('abort', cancel);
  }
  if (!response.ok) {
    const fallback =
      response.status === 403
        ? 'You do not have permission to do that.'
        : response.status === 401
          ? 'Authentication failed.'
          : 'Request failed.';
    const message = body.error || body.message;
    throw Object.assign(
      new Error(typeof message === 'string' && message ? message : fallback),
      {
        status: response.status,
        code: body.code,
        field: body.field,
        state: body.state,
        offline: response.status >= 500,
        expired: !anonymous && response.status === 401,
      },
    );
  }
  return body;
}
