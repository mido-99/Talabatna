/**
 * The shared Playwright test object: a per-test database reset, phone contexts
 * that close themselves, and the one place the suite states why it skips when
 * TEST_DATABASE_URL is unset.
 */

import { expect, test as base, type Browser } from '@playwright/test';
import { openPhone, resetDatabase, type Phone } from './app';

export const databaseSkipReason =
  'TEST_DATABASE_URL is not set: the e2e suite runs against the throwaway talabatna_test schema and needs it to start.';

/** Call once at the top of a spec file, before declaring tests. */
export function skipWithoutDatabase(): void {
  base.skip((process.env.TEST_DATABASE_URL ?? '') === '', databaseSkipReason);
}

export interface PhoneRig {
  open(browser: Browser): Promise<Phone>;
}

export const test = base.extend<{ database: void; phones: PhoneRig }>({
  // Auto fixture: every test starts from an empty schema with the seeded Catalog.
  database: [
    async ({ request }, use) => {
      await resetDatabase(request);
      await use();
    },
    { auto: true },
  ],

  phones: async ({}, use) => {
    const opened: Phone[] = [];
    await use({
      open: async (browser) => {
        const phone = await openPhone(browser);
        opened.push(phone);
        return phone;
      },
    });
    await Promise.all(opened.map((phone) => phone.context.close()));
  },
});

export { expect };
