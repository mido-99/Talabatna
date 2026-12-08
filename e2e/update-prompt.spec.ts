import { strings } from '../shared/strings';
import { createFamily } from './support/app';
import { buildBPath, ownerName } from './support/config';
import { expect, skipWithoutDatabase, test } from './support/fixtures';

skipWithoutDatabase();

test('the update prompt appears when a new build is served', async ({
  browser,
  phones,
  request,
}) => {
  // Stacked waits (30 s controller, 15 s render, 30 s prompt, 30 s reload,
  // 30 s marker) must not outlive the budget even on a slow machine.
  test.setTimeout(180_000);

  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);

  // The first visit installs the worker and gets claimed by it. Workbox-window
  // only treats a later worker as an update when a controller existed at page
  // load, so reload once into the returning-user state first.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
    timeout: 30_000,
  });
  await page.reload();
  await expect(page.getByRole('button', { name: strings.cartTab, exact: true })).toBeVisible();

  const swapped = await request.post(buildBPath);
  expect(swapped.ok()).toBeTruthy();

  // The browser's real update check: the served sw.js changed, so a new worker
  // installs and waits behind the active one.
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
  });

  await expect(page.getByText(strings.pwaUpdateTitle)).toBeVisible({ timeout: 30_000 });

  // Accepting activates the waiting worker, which claims the page and reloads
  // it onto build B's shell. Waiting for that load keeps the failure point
  // clear: no reload, versus a reload that still served build A.
  const reloaded = page.waitForEvent('load', { timeout: 30_000 });
  await page.getByRole('button', { name: strings.pwaUpdateAction, exact: true }).click();
  await reloaded;

  await expect(page.locator('meta[name="e2e-build"]')).toHaveAttribute('content', 'b', {
    timeout: 30_000,
  });
  await expect(page.getByText(strings.pwaUpdateTitle)).toBeHidden();
});
