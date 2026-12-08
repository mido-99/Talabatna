import { defineConfig, devices } from '@playwright/test';
import { appUrl, e2ePort, readyPath } from './e2e/support/config';

// Without the throwaway database there is nothing to serve, so the suite does
// not start a web server; each spec states the skip reason itself.
const hasDatabase = (process.env.TEST_DATABASE_URL ?? '') !== '';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: appUrl,
    // No traces: they record request bodies, and the join response carries the
    // device token. The list reporter and the error context are enough.
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 412, height: 915 } },
    },
  ],
  webServer: hasDatabase
    ? {
        command: 'pnpm exec vite build && pnpm exec tsx e2e/server.ts',
        url: `${appUrl}${readyPath}`,
        reuseExistingServer: false,
        timeout: 120_000,
        env: { E2E_PORT: String(e2ePort) },
      }
    : undefined,
});
