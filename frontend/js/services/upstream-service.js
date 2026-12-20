import { request } from './api-service.js';

const cache = new Map();
export function clearReleases() {
  cache.clear();
}
export async function getUpstream(application, force = false) {
  if (!application?.github_owner) return { state: 'unlinked' };
  const { id, github_owner, github_repo } = application;
  const key = github_owner + '/' + github_repo;
  const prior = cache.get(id);
  if (prior?.key === key) {
    if (prior.pending) return prior.pending;
    if (!force && Date.now() - prior.result.retrieved < 900000)
      return prior.result;
  }
  const entry = { key };
  cache.set(id, entry);
  entry.pending = request('/api/applications/' + id + '/release')
    .then((result) => {
      if (result.name !== key) {
        if (cache.get(id) === entry) cache.delete(id);
        return {
          state: 'unavailable',
          message:
            'The repository changed. Refresh the workspace to load the current link.',
        };
      }
      entry.result = { ...result, retrieved: Date.now() };
      return entry.result;
    })
    .catch((error) => {
      if (cache.get(id) === entry) cache.delete(id);
      if (error.expired || error.name === 'AbortError') throw error;
      // Refreshing the workspace on a denied lookup would trigger it again.
      if (error.status === 403)
        return { state: 'unavailable', message: error.message };
      return {
        state: error.state || 'unavailable',
        message: error.state
          ? error.message
          : 'Release lookup failed. Try again.',
      };
    })
    .finally(() => {
      delete entry.pending;
    });
  return entry.pending;
}
