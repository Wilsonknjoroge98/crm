// One automatic reload before the root error page shows "Scheduled
// Maintenance". Most runtime errors here are transient (a stale chunk after a
// deploy, a dropped request) and a refresh clears them, so we do that refresh
// for the user once. A marker in sessionStorage stops a reload loop when the
// error is real: a second error on the same page within the window shows the
// maintenance page.

export const RETRY_KEY = 'fex:error-retry';
export const RETRY_WINDOW_MS = 30_000;

// Thrown runtime errors are worth a retry. Router error responses (a 404 for
// an unknown URL) would fail the same way again, so they are not.
export const isRetryableError = (error) => error instanceof Error;

export const createRetryGate = (storage, now = () => Date.now()) => {
  // Memo per page load, so a component that renders twice (StrictMode) gets
  // the same answer instead of reading its own marker back.
  const decided = new Map();

  return (path) => {
    if (decided.has(path)) return decided.get(path);
    let allowed = false;
    try {
      const prev = JSON.parse(storage.getItem(RETRY_KEY) || 'null');
      const recent =
        prev && prev.path === path && now() - prev.at < RETRY_WINDOW_MS;
      if (!recent) {
        storage.setItem(RETRY_KEY, JSON.stringify({ path, at: now() }));
        allowed = true;
      }
    } catch {
      // No storage (private mode, blocked): never reload, so no loop.
      allowed = false;
    }
    decided.set(path, allowed);
    return allowed;
  };
};

let defaultGate;
export const claimRetry = (path) => {
  if (!defaultGate) {
    let storage;
    try {
      storage = window.sessionStorage;
    } catch {
      storage = null;
    }
    defaultGate = createRetryGate(
      storage ?? {
        getItem: () => {
          throw new Error('no storage');
        },
        setItem: () => {},
      },
    );
  }
  return defaultGate(path);
};
