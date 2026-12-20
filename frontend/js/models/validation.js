export function fieldError(field, message) {
  return Object.assign(new Error(message), { field });
}
export function required(
  value,
  label,
  max = 200,
  field = label.toLowerCase().replaceAll(' ', '_'),
) {
  const clean = String(value ?? '');
  if (!/[^\s\u0085]/u.test(clean))
    throw fieldError(field, `${label} is required.`);
  if (Array.from(clean).length > max)
    throw fieldError(field, `${label} must be ${max} characters or fewer.`);
  return clean;
}
export function email(value) {
  const field = 'email';
  const clean = required(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean))
    throw fieldError(field, 'Enter a valid email address.');
  return clean;
}
export function password(value) {
  const field = 'password';
  const clean = String(value ?? '');
  if (
    Array.from(clean).length < 8 ||
    new TextEncoder().encode(clean).length > 72 ||
    clean.includes('\0')
  )
    throw fieldError(
      field,
      'Use at least 8 characters and at most 72 UTF-8 bytes, without NUL.',
    );
  return clean;
}
export function httpUrl(value) {
  const field = 'url';
  const clean = String(value ?? '');
  if (!/[^\s\u0085]/u.test(clean)) return '';
  if (clean.length > 2048)
    throw fieldError(field, 'URL must be 2048 characters or fewer.');
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw fieldError(
      field,
      'Enter a full URL beginning with https:// or http://.',
    );
  }
  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  )
    throw fieldError(field, 'Use an HTTP(S) URL without embedded credentials.');
  return clean;
}
