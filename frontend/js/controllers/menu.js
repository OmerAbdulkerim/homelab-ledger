// The same links are always available on wide screens. Observe the trigger
// itself so layout changes caused by text scaling also reset the disclosure.
export function setupMenu(toggle) {
  const nav = toggle.nextElementSibling;
  const header = toggle.closest('header');
  const close = () => toggle.setAttribute('aria-expanded', 'false');
  let compact = toggle.offsetWidth > 0;
  let focused;
  const observer = new ResizeObserver(() => {
    if (!toggle.isConnected) return observer.disconnect();
    const next = toggle.offsetWidth > 0;
    if (compact === next) return;
    compact = next;
    close();
    if (
      focused &&
      !focused.offsetWidth &&
      (document.activeElement === focused ||
        document.activeElement === document.body)
    )
      (compact ? toggle : nav.querySelector('[aria-current], a')).focus({
        preventScroll: true,
      });
  });
  observer.observe(toggle);
  toggle.addEventListener('click', () => {
    toggle.setAttribute(
      'aria-expanded',
      String(toggle.getAttribute('aria-expanded') !== 'true'),
    );
  });
  header.addEventListener('keydown', (event) => {
    if (
      event.key === 'Escape' &&
      toggle.getAttribute('aria-expanded') === 'true'
    ) {
      close();
      toggle.focus();
    }
  });
  const page = header.closest('.landing') || header.parentElement;
  function dismiss(event) {
    if (!toggle.isConnected) return;
    if (event.type === 'focusin') {
      focused = event.target;
      if (nav.contains(focused)) return;
    }
    if (!toggle.contains(event.target)) close();
  }
  // Use a per-render parent for the landing page and a stable document for
  // the workspace. Stop listening when the header is replaced.
  const controller = new AbortController();
  for (const name of ['click', 'focusin'])
    page.addEventListener(name, dismiss, { signal: controller.signal });
  return () => {
    controller.abort();
    observer.disconnect();
  };
}
