import { hasPassword } from './forms.js';
import { element } from '../views/ui.js';

// Store only the user's edits so refreshing never replaces unrelated server changes.
function fields(form) {
  return Array.from(form.elements).filter(
    (field) => field.name && field.type !== 'password',
  );
}
export function beginEdit(form, record) {
  if (!form) return null;
  const initial = Object.fromEntries(
    fields(form).map((field) => [field.name, field.value]),
  );
  return { form, record, initial, version: record?.row_version };
}
export function capture(edit, userId, route) {
  if (!edit) return null;
  const values = {};
  for (const field of fields(edit.form)) {
    if (field.value !== edit.initial[field.name])
      values[field.name] = field.value;
  }
  return {
    userId,
    route,
    version: edit.version,
    values,
    reenterPassword: hasPassword(edit.form),
  };
}

export function restore(edit, draft) {
  const { form, record } = edit;
  const conflict = draft.version !== record?.row_version;
  const panel = element('conflict-review');
  for (const field of fields(form)) {
    if (!Object.hasOwn(draft.values, field.name)) continue;
    const saved =
      field.tagName === 'SELECT'
        ? field.selectedOptions[0]?.textContent
        : field.value;
    const item = element('record-field');
    item.querySelector('dt').textContent =
      field.labels[0]?.querySelector('[data-label]')?.textContent || field.name;
    item.querySelector('dd').textContent = saved || 'Empty';
    panel.querySelector('dl').append(item);
    field.value = draft.values[field.name];
    if (field.tagName === 'SELECT' && field.selectedIndex === -1) {
      // Keep the draft ID through further refreshes until a replacement is chosen.
      const missing = new Option(
        'Selection unavailable',
        draft.values[field.name],
      );
      missing.disabled = true;
      field.append(missing);
      missing.selected = true;
      field.setCustomValidity(
        'This selection is no longer available. Choose another option.',
      );
      field.addEventListener(
        'change',
        () => {
          missing.remove();
          field.setCustomValidity('');
        },
        { once: true },
      );
    }
  }
  if (conflict) {
    // Further refreshes must not count as reviewing the new version.
    edit.version = draft.version;
    form.prepend(panel);
    form.querySelector('[type=submit]').disabled = true;
    panel.querySelector('button').focus();
  }
}
