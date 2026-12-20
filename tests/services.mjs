import assert from 'node:assert/strict';
import { seedData } from './fixtures.mjs';
import { request, token } from '../frontend/js/services/api-service.js';
import * as auth from '../frontend/js/services/auth-service.js';
import * as ledger from '../frontend/js/services/ledger-service.js';
import { getUpstream } from '../frontend/js/services/upstream-service.js';
import {
  required,
  password,
  httpUrl,
} from '../frontend/js/models/validation.js';

const memory = new Map();
globalThis.sessionStorage = {
  getItem: (k) => memory.get(k),
  setItem: (k, v) => memory.set(k, v),
  removeItem: (k) => memory.delete(k),
};
const data = seedData(),
  calls = [];
const user = { ...data.users[1], row_version: 1 };
let reply;
globalThis.fetch = async (path, options) => {
  calls.push({ path, ...options });
  if (reply) return reply(path, options);
  if (path === '/api/auth/register')
    return Response.json({ user, token: 'session' });
  if (path === '/api/auth/me') return Response.json(user);
  if (path === '/api/assignees')
    return Response.json(data.users.map(({ id, name }) => ({ id, name })));
  return Response.json(
    data[path.slice(5).replace('maintenance-tasks', 'maintenance')],
  );
};
assert.throws(() => required(' \uFEFF\u0085', 'Name'));
assert.equal(required('  café  ', 'Name'), '  café  ');
assert.throws(() => password('😀'.repeat(19)));
assert.throws(() => password('hello\0world'));
assert.equal(password('😀'.repeat(18)), '😀'.repeat(18));
for (const url of [
  'javascript:alert(1)',
  'http://user:pass@example.org',
  'file:///tmp/a',
])
  assert.throws(() => httpUrl(url));
await assert.rejects(request('https://example.test/api/'), /Unknown API/);
const input = {
  name: 'Mina',
  email: user.email,
  password: 'abcdefgh',
  confirm_password: 'abcdefgh',
  role: 'admin',
};
assert.throws(
  () => auth.register({ ...input, confirm_password: 'no' }),
  /match/,
);
await auth.register(input);
assert.deepEqual(Object.keys(JSON.parse(calls[0].body)), [
  'name',
  'email',
  'password',
]);
assert.equal(calls[0].headers.Authorization, undefined);
assert.equal(auth.currentUser().role, 'user');
await auth.verify();
await ledger.refresh();
assert.ok(
  calls
    .slice(1)
    .every((call) => call.headers.Authorization === 'Bearer session'),
);
assert.ok(!calls.some((call) => call.path === '/api/users'));
assert.ok(calls.some((call) => call.path === '/api/maintenance-tasks'));
const snapshot = ledger.snapshot();
assert.equal(snapshot.users[0].email, undefined);
const assigned = data.maintenance[0].assigned_user_id;
data.maintenance[0].assigned_user_id = 99999;
await assert.rejects(ledger.refresh(), { offline: true });
data.maintenance[0].assigned_user_id = assigned;
await ledger.refresh(() => false);
assert.equal(ledger.snapshot(), snapshot);
reply = () => Response.json({ ...user, name: 'Superseded' });
await auth.verify(() => false);
assert.equal(auth.currentUser().name, user.name);
reply = undefined;
assert.equal(ledger.get('servers', 1).name, data.servers[0].name);
assert.deepEqual(
  ledger.payload('servers', {
    cpu_model: '',
    ram_mib: '4096',
    cpu_cores: '',
    purpose: '  lab  ',
  }),
  { cpu_model: null, ram_mib: 4096, cpu_cores: null, purpose: '  lab  ' },
);
assert.throws(() => ledger.payload('servers', { ram_mib: '0' }));
assert.deepEqual(
  ledger.payload('servers', { cpu_cores: '65535', ram_mib: '65536' }),
  { cpu_cores: 65535, ram_mib: 65536 },
);
assert.throws(() => ledger.payload('servers', { cpu_cores: '65536' }), {
  field: 'cpu_cores',
});
assert.deepEqual(
  ledger.payload('maintenance', {
    target: 'server:1',
    due_on: '',
    title: 'Fix',
  }),
  { server_id: 1, deployment_id: null, due_on: null, title: 'Fix' },
);
assert.throws(
  () => ledger.payload('maintenance', { status: 'completed', outcome: ' ' }),
  /Outcome/,
);
assert.throws(
  () => ledger.payload('deployments', { status: 'running' }),
  /Installed/,
);
assert.deepEqual(
  ledger.payload('deployments', {
    server_id: '2',
    application_id: '3',
    deployed_on: '',
    label: 'staging',
  }),
  { server_id: 2, application_id: 3, deployed_on: null, label: 'staging' },
);
assert.throws(
  () => ledger.payload('users', { role: 'admin' }, { role: 'user' }),
  /password/,
);
assert.deepEqual(
  ledger.payload(
    'users',
    { password: '', name: 'Test', current_password: 'secret' },
    { name: 'Before' },
  ),
  { name: 'Test' },
);
await assert.rejects(
  auth.updateAccount({ email: 'new@example.test' }, user),
  /password/,
);
reply = () =>
  Response.json({ error: 'stale', code: 'stale_record' }, { status: 409 });
await assert.rejects(
  ledger.save(
    'servers',
    { name: 'Edited', hostname: 'same' },
    { id: 1, row_version: 7, hostname: 'same' },
  ),
  { code: 'stale_record' },
);
assert.equal(calls.at(-1).headers['X-Record-Version'], '7');
assert.deepEqual(JSON.parse(calls.at(-1).body), { name: 'Edited' });
assert.equal(snapshot.servers[0].name, data.servers[0].name);
reply = () =>
  Response.json(
    { message: 'Unavailable', state: 'unavailable' },
    { status: 502 },
  );
await assert.rejects(ledger.refresh(), { offline: true });
assert.equal(ledger.snapshot(), snapshot);
const app = data.applications[0];
assert.equal((await getUpstream(app)).state, 'unavailable');
assert.equal((await getUpstream({})).state, 'unlinked');
const repository = app.github_owner + '/' + app.github_repo;
reply = () =>
  Response.json({ state: 'available', name: 'another/repository', tag: 'v1' });
assert.equal((await getUpstream(app)).state, 'unavailable');
reply = () =>
  Response.json({ state: 'available', name: repository, tag: 'v2' });
const before = calls.length;
await Promise.all([getUpstream(app), getUpstream(app)]);
await getUpstream(app);
assert.equal(calls.length, before + 1);
await getUpstream(app, true);
reply = () =>
  Response.json({ state: 'no-release', name: app.github_owner + '/other' });
const relinked = { ...app, github_repo: 'other' };
const now = Date.now;
try {
  let elapsed = 0;
  Date.now = () => 1700000000000 + elapsed;
  const first = await getUpstream(relinked);
  assert.equal(first.state, 'no-release');
  assert.equal(calls.length, before + 3);
  elapsed = 899999;
  assert.equal(await getUpstream(relinked), first);
  assert.equal(calls.length, before + 3);
  elapsed = 900000;
  const fresh = await getUpstream(relinked);
  assert.equal(fresh.retrieved - first.retrieved, elapsed);
  assert.equal(calls.length, before + 4);
} finally {
  Date.now = now;
}
reply = () => Response.json({ error: 'denied' }, { status: 403 });
assert.deepEqual(await getUpstream(app, true), {
  state: 'unavailable',
  message: 'denied',
});
await assert.rejects(ledger.remove('servers', { id: 1, row_version: 2 }), {
  status: 403,
  expired: false,
});
reply = () => Response.json({ error: 'signed out' }, { status: 401 });
await assert.rejects(getUpstream(app, true), { expired: true });
await assert.rejects(auth.verify(), { expired: true });
auth.logout();
assert.equal(ledger.snapshot(), null);
assert.equal(token(), undefined);
assert.equal(memory.size, 0);

for (const body of ['', 'null', 'Not JSON']) {
  reply = () => new Response(body, { status: 401 });
  await assert.rejects(request('/api/servers'), {
    status: 401,
    expired: true,
    offline: false,
  });
  await assert.rejects(request('/api/auth/login', { anonymous: true }), {
    status: 401,
    expired: false,
    offline: false,
  });
  reply = () => new Response(body, { status: 403 });
  await assert.rejects(request('/api/servers'), {
    status: 403,
    expired: false,
    offline: false,
    message: 'You do not have permission to do that.',
  });
}
reply = () => new Response('Not JSON');
await assert.rejects(request('/api/servers'), { offline: true });

const storage = globalThis.sessionStorage;
const blocked = () => {
  throw new DOMException('Blocked', 'SecurityError');
};
try {
  globalThis.sessionStorage = { ...storage, setItem: blocked };
  reply = () => Response.json({ user, token: 'in-memory' });
  await auth.register(input);
  assert.equal(token(), 'in-memory');
  reply = () => Response.json(user);
  await auth.verify();
  assert.equal(calls.at(-1).headers.Authorization, 'Bearer in-memory');
  globalThis.sessionStorage = { getItem: blocked, removeItem: blocked };
  auth.logout();
  assert.equal(token(), undefined);
  globalThis.sessionStorage = { getItem: () => 'stale' };
  assert.equal(token(), undefined);
} finally {
  globalThis.sessionStorage = storage;
}
console.log(
  'PASS: authenticated transport, validation, payload mapping, atomic snapshots, release cache and errors.',
);
