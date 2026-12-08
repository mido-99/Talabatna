import { configDefaults, defineConfig } from 'vitest/config';

// Vitest runs the unit and API tests; the Playwright specs in e2e/ have their
// own runner and must never be collected here.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
