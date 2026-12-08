import { expect, skipWithoutDatabase, test } from './support/fixtures';
import { strings } from '../shared/strings';

skipWithoutDatabase();

test('a stuck local database shows a way out instead of loading forever', async ({
  browser,
  phones,
}) => {
  const { page } = await phones.open(browser);
  await page.addInitScript(() => {
    // The request never fires, like a phone whose database is blocked.
    indexedDB.open = () => ({}) as IDBOpenDBRequest;
  });
  await page.goto('/');

  await expect(page.getByText(strings.loading)).toBeVisible();
  await expect(page.getByText(strings.startFailed)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: strings.startRetry })).toBeVisible();
  await expect(page.getByRole('button', { name: strings.startReset })).toBeVisible();
});
