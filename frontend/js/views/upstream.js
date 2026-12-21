import { timeLabel, element, view, text, versionValue } from './ui.js';

export function upstreamContainer(application, installed = null) {
  const section = element('upstream-section');
  section.dataset.applicationId = application.id;
  if (installed !== null) {
    section.dataset.installed = installed || '';
    text(section, 'h3', 'Versions');
  }
  if (!application.github_owner)
    section.querySelector('[data-action=retry-upstream]').remove();
  return section;
}

export function upstreamResult(result, installed) {
  const root = view('upstream-versions');
  if (installed === undefined) root.querySelector('[data-installed]').remove();
  else
    root
      .querySelector('[data-installed] strong')
      .replaceChildren(versionValue(installed));
  if (installed?.length > 12 || result.tag?.length > 12)
    root.querySelector('.version-comparison').classList.add('long-version');
  const latest = root.querySelector('[data-latest] strong');
  const noRelease = result.state === 'no-release';
  const release = root.querySelector('.release-link');
  if (
    result.state === 'loading' ||
    result.state === 'unlinked' ||
    ['unavailable', 'rate-limited'].includes(result.state)
  ) {
    latest.classList.add('no-release-value');
    if (result.state === 'loading')
      latest.append(element('release-placeholder'));
    else
      latest.textContent =
        result.state === 'unlinked' ? 'No repository linked' : result.message;
    release.remove();
    root.querySelector('.api-caption').remove();
    return root;
  }
  latest.textContent = noRelease ? 'No published release' : result.tag;
  latest.classList.toggle('no-release-value', noRelease);
  release.href = noRelease ? result.repositoryUrl : result.releaseUrl;
  text(
    release,
    '[data-label]',
    noRelease ? 'Open repository' : 'Read release notes',
  );
  text(
    root,
    '.api-caption',
    result.retrieved ? 'Checked ' + timeLabel(result.retrieved) : '',
  );
  return root;
}
