/**
 * Page readiness registry.
 *
 * Data-fetching components call markPageDataReady(key) when their CMS data has
 * loaded. A page (e.g. the homepage) awaits a set of keys so the branded
 * loader can stay on screen until everything has actually loaded — instead of
 * revealing skeletons or fallback images mid-load.
 *
 * Marks are idempotent and persist for the SPA session, so repeat visits and
 * realtime refetches don't re-trigger the wait.
 */

const resolved = new Map<string, boolean>();
const waiters = new Map<string, Set<() => void>>();

export function markPageDataReady(key: string): void {
  if (resolved.get(key)) return;
  resolved.set(key, true);
  waiters.get(key)?.forEach((fn) => fn());
  waiters.delete(key);
}

export function arePageDataReady(keys: string[]): boolean {
  return keys.every((key) => resolved.get(key) === true);
}

/**
 * Resolves when every key is marked ready — or after timeoutMs, whichever
 * comes first. Also enforces a minimum display time (minMs) so the branded
 * loader never just flickers past on the first visit.
 */
export function waitPageData(keys: string[], timeoutMs = 8000, minMs = 1600): Promise<void> {
  const alreadyReady = arePageDataReady(keys);
  if (alreadyReady) return Promise.resolve();

  const waitKey = (key: string): Promise<void> => {
    if (resolved.get(key)) return Promise.resolve();
    return new Promise<void>((res) => {
      const set = waiters.get(key) ?? new Set<() => void>();
      set.add(res);
      waiters.set(key, set);
    });
  };

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((res) => {
    timeoutId = setTimeout(res, timeoutMs);
  });
  const readiness = Promise.race([
    Promise.all(keys.map(waitKey)).then(() => undefined),
    timeout,
  ]).finally(() => {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  });

  return Promise.all([
    readiness,
    new Promise<void>((res) => setTimeout(res, minMs)),
  ]).then(() => undefined);
}
