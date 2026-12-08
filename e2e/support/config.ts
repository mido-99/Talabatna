/**
 * Shared constants for the Playwright config, the test server and the specs.
 * The SETUP_KEY lives here only so the spec and the harness agree on the test
 * value; it is never printed and never used outside the throwaway server.
 */

export const e2ePort = Number(process.env.E2E_PORT ?? 4310);

export const appUrl = `http://localhost:${e2ePort}`;

export const setupKey = 'e2e-setup-key';

/** Test-only values so the push routes load; no push is ever sent by the suite. */
export const flushSecret = 'e2e-flush-secret';
export const vapidPublicKey = 'e2e-vapid-public-key';

/** Harness control paths, never part of the app. */
export const readyPath = '/__e2e/ready';
export const resetPath = '/__e2e/reset';
export const buildBPath = '/__e2e/build-b';

/** Member names used as test data (not UI copy). */
export const ownerName = 'Mona';
export const guestName = 'Ali';
export const renamedOwner = 'Mona Updated';

/**
 * How long a spec waits for another phone's poll. The sync client backs off to
 * 30 s after a failed poll, so an assertion that depends on a sync round trip
 * has to outlast that backoff, not just the 5 s poll.
 */
export const syncTimeout = 45_000;
