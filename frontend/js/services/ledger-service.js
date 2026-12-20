import { store } from '../models/store.js';
import { request } from './api-service.js';
import {
  fieldError,
  required,
  httpUrl,
  email,
  password,
} from '../models/validation.js';
import { entities } from '../models/entities.js';

function path(entity, id) {
  if (!Object.hasOwn(entities, entity)) throw new Error('Unknown record type.');
  return (
    '/api/' +
    (entity === 'maintenance' ? 'maintenance-tasks' : entity) +
    (id ? '/' + Number(id) : '')
  );
}
export const snapshot = () => store.data;
export const get = (entity, id) =>
  store.data[entity].find((row) => row.id === Number(id));

export async function refresh(isCurrent = () => true) {
  const actor = store.user;
  if (!actor || actor.must_change_password) return;
  const pairs = await Promise.all(
    Object.keys(entities).map(async (entity) => {
      const url =
        entity === 'users' && actor.role !== 'admin'
          ? '/api/assignees'
          : path(entity);
      return [entity, await request(url)];
    }),
  );
  if (!isCurrent() || actor !== store.user) return;
  const data = Object.fromEntries(pairs);
  const ids = Object.fromEntries(
    pairs.map(([name, rows]) => [name, new Set(rows.map((row) => row.id))]),
  );
  if (
    data.deployments.some(
      (row) =>
        !ids.servers.has(row.server_id) ||
        !ids.applications.has(row.application_id),
    ) ||
    data.maintenance.some(
      (row) =>
        (row.assigned_user_id !== null &&
          !ids.users.has(row.assigned_user_id)) ||
        (row.server_id
          ? !ids.servers.has(row.server_id)
          : !ids.deployments.has(row.deployment_id)),
    )
  ) {
    throw Object.assign(
      new Error('Inventory changed during loading. Refresh to continue.'),
      { offline: true },
    );
  }
  store.data = data;
}

function positive(value, label, field, max = 4294967295) {
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max)
    throw fieldError(
      field,
      `Enter a whole number from 1 to ${max} for ${label}.`,
    );
  return Number(value);
}

export function payload(entity, input, original) {
  const data = {};
  for (const field of entities[entity].fields) {
    const key = field.name;
    if (!Object.hasOwn(input, key)) continue;
    let value = input[key];
    if (key === 'target') {
      const match = /^(server|deployment):(\d+)$/.exec(value);
      if (!match) throw fieldError('target', 'Choose a task target.');
      const id = positive(match[2], 'target', 'target');
      if (!original || original[match[1] + '_id'] !== id) {
        data.server_id = match[1] === 'server' ? id : null;
        data.deployment_id = match[1] === 'deployment' ? id : null;
      }
      continue;
    }
    if (key === 'current_password') continue;
    if (key === 'password' && original && !value) continue;
    if (field.required)
      value = required(value, field.label, field.max ?? 5000, key);
    if (key.endsWith('_id') || field.type === 'number')
      value =
        value === '' ? null : positive(value, field.label, key, field.max);
    if (field.type === 'date' || field.nullable)
      value = value === '' ? null : value;
    if (key === 'url') value = httpUrl(value);
    if (key === 'email') value = email(value);
    if (key === 'password') value = password(value);
    if (!original || original[key] !== value) data[key] = value;
  }
  if (!Object.keys(data).length)
    throw new Error('Change a field before saving.');
  if (
    entity === 'users' &&
    (!original || data.role || data.email || data.password)
  ) {
    if (!input.current_password)
      throw fieldError(
        'current_password',
        'Confirm your current administrator password.',
      );
    data.current_password = input.current_password;
  }
  if (
    entity === 'maintenance' &&
    (data.status ?? original?.status) === 'completed'
  )
    required(data.outcome ?? original?.outcome, 'Outcome', 5000);
  if (
    entity === 'deployments' &&
    (data.status ?? original?.status ?? 'planned') !== 'planned'
  )
    required(
      data.installed_version ?? original?.installed_version,
      'Installed version',
      100,
    );
  return data;
}
export function save(entity, input, original) {
  return request(path(entity, original?.id), {
    method: original ? 'PATCH' : 'POST',
    data: payload(entity, input, original),
    version: original?.row_version,
  });
}
export function remove(entity, row, currentPassword) {
  return request(path(entity, row.id), {
    method: 'DELETE',
    version: row.row_version,
    data:
      entity === 'users' ? { current_password: currentPassword } : undefined,
  });
}
