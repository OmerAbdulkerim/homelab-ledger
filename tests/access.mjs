import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const origin = process.argv[2],
  proof = process.env.HOMELAB_API_TEST_RUN;
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(/^[a-f0-9]{32}$/.test(proof ?? ''), 'Invalid test run ID.');
const ids = [];
const denied = new Map();
async function call(token, method, path, status, data, version) {
  const headers = { 'X-Homelab-Test-Run': proof };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (version !== undefined) headers['X-Record-Version'] = String(version);
  if (data) headers['Content-Type'] = 'application/json';
  const response = await fetch(origin + path, {
    method,
    headers,
    body: JSON.stringify(data),
    redirect: 'error',
  });
  assert.ok(
    response.headers.get('x-homelab-test-run') === proof,
    'Test server proof mismatch.',
  );
  const id = response.headers.get('x-request-id');
  assert.match(id, /^[a-f0-9]{16}$/);
  ids.push(id);
  if (status === 401 || status === 403) denied.set(id, status);
  assert.equal(response.status, status, method + ' ' + path);
  const result = await response.json();
  assert.ok(
    !/password_hash|token_version|PDOException|Stack trace/.test(
      JSON.stringify(result),
    ),
    'A private field or internal error was exposed.',
  );
  return result;
}
await call(null, 'GET', '/openapi.json', 200);
await call(null, 'POST', '/api/servers/1', 405);
const methodDenied = ids.at(-1);
const adminPassword = 'ledger-admin';
const confirm = { current_password: adminPassword };
const login = (email, password, status = 200) =>
  call(null, 'POST', '/api/auth/login', status, { email, password });
const { token: admin } = await login('admin@homelab.example', adminPassword);
const users = await call(admin, 'GET', '/api/users', 200);
assert.deepEqual(
  users.map((u) => u.email),
  ['admin@homelab.example', 'user@homelab.example'],
);
const { token: regular } = await login(users[1].email, 'ledger-user');
await login(users[1].email, 'invalid-test-password', 401);
for (const path of [
  '/api/users',
  '/api/servers',
  '/api/maintenance-tasks',
  '/api/deployments',
  '/api/applications/1/release',
  '/api/auth/me',
  '/api/assignees',
]) {
  await call(null, 'GET', path, 401);
  await call('invalid', 'GET', path, 401);
}
for (const path of [
  '/backend/config/local.php',
  '/backend/logs/info.log',
  '/.git/config',
  '/database/homelab-ledger.sql',
  '/vendor/autoload.php',
])
  await call(null, 'GET', path, 404);
await call(regular, 'POST', '/api/servers', 403, {});
await call(regular, 'GET', '/api/users', 403);
assert.deepEqual(
  Object.keys((await call(regular, 'GET', '/api/assignees', 200))[0]),
  ['id', 'name'],
);
await call(regular, 'PATCH', '/api/auth/me', 403, { role: 'admin' }, 1);
const accounts = [],
  tasks = [];
const temp = {
  name: 'Access check',
  email: 'access@example.test',
  password: 'temporary-123',
};
const me = '/api/auth/me',
  work = '/api/maintenance-tasks';
async function remove(path) {
  const row = await call(admin, 'GET', path, 200);
  await call(
    admin,
    'DELETE',
    path,
    200,
    path.startsWith('/api/users') ? confirm : undefined,
    row.row_version,
  );
}
try {
  await call(null, 'POST', '/api/auth/register', 422, {
    ...temp,
    role: 'admin',
  });
  const session = await call(null, 'POST', '/api/auth/register', 201, temp);
  const path = '/api/users/' + session.user.id;
  accounts.push(path);
  assert.equal(session.user.role, 'user');
  const user = session.token;
  for (const version of [undefined, 'bad', 0, 4294967296])
    await call(
      user,
      'PATCH',
      me,
      400,
      { email: 'changed@example.test' },
      version,
    );
  await call(
    user,
    'PATCH',
    me,
    422,
    { email: 'changed@example.test', current_password: 'bad' },
    1,
  );
  await call(user, 'PATCH', me, 200, { name: 'New name' }, 1);
  assert.equal((await call(user, 'GET', me, 200)).name, 'New name');
  const init = { title: 'My request', server_id: 1 };
  await call(user, 'POST', work, 403, { ...init, assigned_user_id: 2 });
  const task = await call(user, 'POST', work, 201, init);
  const url = work + '/' + task.id;
  tasks.push(url);
  assert.equal(task.assigned_user_id, session.user.id);
  assert.equal(task.status, 'open');
  await call(user, 'PATCH', url, 400, { title: 'Missing version' });
  await call(regular, 'PATCH', url, 403, { title: 'Wrong assignee' }, 1);
  await call(user, 'PATCH', url, 403, { due_on: null }, 1);
  await call(user, 'DELETE', url, 403, undefined, 1);
  const done = await call(
    user,
    'PATCH',
    url,
    200,
    { status: 'completed', outcome: 'fixed' },
    1,
  );
  assert.ok(done.completed_at);
  const conflict = await call(admin, 'PATCH', url, 409, { title: 'Stale' }, 1);
  assert.equal(conflict.code, 'stale_record');
  await call(admin, 'DELETE', url, 409, undefined, 1);
  assert.deepEqual(await call(user, 'GET', url, 200), done);
  const reopened = await call(user, 'PATCH', url, 200, { status: 'open' }, 2);
  assert.equal(reopened.outcome, 'fixed');
  assert.equal(reopened.completed_at, null);
  await call(admin, 'PATCH', url, 200, { assigned_user_id: 2 }, 3);
  await call(user, 'PATCH', url, 403, { title: 'Reassigned' }, 3);
  await call(
    admin,
    'PATCH',
    url,
    200,
    { assigned_user_id: session.user.id },
    4,
  );
  await call(
    admin,
    'PATCH',
    path,
    422,
    { role: 'admin', current_password: 'wrong' },
    2,
  );
  await call(admin, 'PATCH', path, 200, { role: 'admin', ...confirm }, 2);
  await call(user, 'GET', me, 401);
  const promoted = await login(temp.email, temp.password);
  await call(
    promoted.token,
    'PATCH',
    path,
    409,
    { role: 'user', current_password: temp.password },
    3,
  );
  await call(admin, 'PATCH', path, 200, { role: 'user', ...confirm }, 3);
  await call(promoted.token, 'GET', me, 401);
  const second = await login(temp.email, temp.password);
  await call(second.token, 'POST', '/api/auth/logout-everywhere', 200);
  await call(second.token, 'GET', me, 401);
  const current = await login(temp.email, temp.password);
  const email = 'changed@example.test';
  await call(
    current.token,
    'PATCH',
    me,
    200,
    { email, current_password: temp.password },
    current.user.row_version,
  );
  await call(current.token, 'GET', me, 401);
  assert.equal((await login(email, temp.password)).user.id, session.user.id);
  await remove(path);
  accounts.pop();
  const unassigned = await call(admin, 'GET', url, 200);
  assert.equal(unassigned.assigned_user_id, null);
  assert.equal(unassigned.row_version, 6);
  const created = await call(admin, 'POST', '/api/users', 201, {
    ...temp,
    ...confirm,
  });
  const target = '/api/users/' + created.id;
  accounts.push(target);
  const restricted = await login(temp.email, temp.password);
  assert.equal(restricted.user.must_change_password, 1);
  await call(restricted.token, 'GET', '/api/servers', 403);
  await call(
    restricted.token,
    'PATCH',
    me,
    422,
    { current_password: temp.password, password: temp.password },
    1,
  );
  await call(restricted.token, 'PATCH', me, 403, { name: 'Bypass' }, 1);
  await call(
    restricted.token,
    'PATCH',
    me,
    200,
    { current_password: temp.password, password: 'new-test-password' },
    1,
  );
  await call(restricted.token, 'GET', me, 401);
  const changed = await login(temp.email, 'new-test-password');
  await call(changed.token, 'GET', '/api/servers', 200);
  await call(
    admin,
    'PATCH',
    target,
    200,
    { password: 'second-temporary', ...confirm },
    2,
  );
  await call(changed.token, 'GET', me, 401);
  const reset = await login(temp.email, 'second-temporary');
  await call(reset.token, 'GET', '/api/servers', 403);
  await remove(target);
  accounts.pop();
  await call(reset.token, 'GET', me, 401);
} finally {
  for (const path of [...tasks, ...accounts]) await remove(path);
}
const dir = 'test-results/' + createHash('sha256').update(proof).digest('hex');
const info = readFileSync(dir + '/info.log', 'utf8'),
  errors = readFileSync(dir + '/error.log', 'utf8');
const summaries = info
  .split('\n')
  .filter((line) => / INFO (GET|POST|PATCH|DELETE) /.test(line));
for (const id of ids)
  assert.equal(
    summaries.filter((line) => line.endsWith('request=' + id)).length,
    1,
  );
assert.ok(/login success/.test(info));
assert.ok(/register success/.test(info));
assert.ok(/login failed/.test(errors));
assert.ok(
  summaries.some(
    (line) =>
      line.endsWith('request=' + methodDenied) &&
      line.includes(' INFO POST /api/servers/@id 405 '),
  ),
);
const rejections = errors
  .split('\n')
  .filter((line) => line.includes(' ERROR rejected '));
for (const [id, status] of denied) {
  const matches = rejections.filter((line) => line.endsWith('request=' + id));
  assert.equal(matches.length, 1);
  assert.ok(matches[0].includes(' ' + status + ' user='));
}
for (const value of [
  proof,
  admin,
  regular,
  temp.password,
  adminPassword,
  'invalid-test-password',
])
  assert.ok(!(info + errors).includes(value));
console.log(
  'PASS: sessions, permissions, conflict handling, private paths, correlated logs and redaction.',
);
