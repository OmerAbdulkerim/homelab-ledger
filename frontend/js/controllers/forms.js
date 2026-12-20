// Take the request payload before locking the controls. Unlock on failure
// before moving focus to a field or restoring a conflicting draft.
export function lockSubmission(root, button, label) {
  const controls = [
    ...root.querySelectorAll(
      'input:enabled, select:enabled, textarea:enabled, button:enabled',
    ),
  ];
  const cancel = root.querySelector(
    '[data-cancel], [data-action="cancel-delete"]',
  );
  const original = [...button.childNodes];
  const preventClose = (event) => event.preventDefault();
  root.addEventListener('cancel', preventClose);
  root.setAttribute('aria-busy', 'true');
  if (cancel) cancel.hidden = true;
  for (const control of controls) control.disabled = true;
  button.textContent = label;
  return () => {
    root.removeEventListener('cancel', preventClose);
    root.removeAttribute('aria-busy');
    if (cancel) cancel.hidden = false;
    for (const control of controls) control.disabled = false;
    button.replaceChildren(...original);
  };
}

export function clearFormError(root) {
  root.querySelector('.form-error').hidden = true;
  root.querySelector('.field-error')?.remove();
  for (const input of root.querySelectorAll('[aria-invalid]')) {
    input.removeAttribute('aria-invalid');
    const description = input
      .getAttribute('aria-describedby')
      ?.split(' ')
      .filter((id) => id !== 'field-error')
      .join(' ');
    if (description) input.setAttribute('aria-describedby', description);
    else input.removeAttribute('aria-describedby');
  }
}

export function showFormError(root, error) {
  document.querySelector('#notice').hidden = true;
  clearFormError(root);
  const field = error.field && root.elements?.namedItem(error.field);
  if (field && !field.disabled && field.labels?.length) {
    const message = document.createElement('span');
    message.className = 'field-error';
    message.id = 'field-error';
    message.setAttribute('role', 'alert');
    message.textContent = error.message;
    field.labels[0].append(message);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute(
      'aria-describedby',
      [field.getAttribute('aria-describedby'), message.id]
        .filter(Boolean)
        .join(' '),
    );
    field.focus();
    message.scrollIntoView({ block: 'nearest' });
    return;
  }
  const message = root.querySelector('.form-error');
  message.textContent = error.message;
  message.hidden = false;
  message.tabIndex = -1;
  message.focus();
}

export function syncRecordFields(form) {
  if (form?.dataset.form !== 'record') return;
  const status = form.elements.namedItem('status')?.value;
  const outcome = form.elements.namedItem('outcome');
  const version = form.elements.namedItem('installed_version');
  const conditional = outcome || version;
  if (conditional) {
    conditional.required = outcome
      ? status === 'completed'
      : status !== 'planned';
    conditional.setCustomValidity(
      conditional.required && !/[^\s\u0085]/u.test(conditional.value)
        ? outcome
          ? 'Describe the outcome to complete this task.'
          : 'Installed version is required.'
        : '',
    );
    conditional.labels[0].querySelector('[data-label]').textContent =
      (outcome ? 'Outcome' : 'Installed version') +
      (conditional.required ? ' (required)' : '');
  }
  for (const summary of form.querySelectorAll('.selection-summary')) {
    const select = summary.closest('label').control;
    const value = select.selectedOptions[0]?.textContent || 'Choose a record';
    if (summary.textContent !== value) summary.textContent = value;
    summary.classList.toggle('muted', !select.value);
  }
}

export function hasPassword(root) {
  return [...root.querySelectorAll('input[type=password]')].some(
    (field) => field.value !== '' && !field.closest('dialog:not([open])'),
  );
}
