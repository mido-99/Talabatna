import {
  addFromAddPage,
  createFamily,
  expectCartQuantity,
  openTab,
  seedItem,
  serverQuantity,
} from './support/app';
import { expect, skipWithoutDatabase, test } from './support/fixtures';
import { ownerName, syncTimeout } from './support/config';

skipWithoutDatabase();

test('an add made offline reaches the server exactly once after reconnecting', async ({
  browser,
  phones,
  request,
}) => {
  const milk = seedItem('milk');
  const { context, page } = await phones.open(browser);
  const { credentials } = await createFamily(page, ownerName);

  await context.setOffline(true);
  await addFromAddPage(page, milk);

  // The optimistic Cart reads IndexedDB only, so it shows the item at once.
  await openTab(page, 'cart');
  await expectCartQuantity(page, milk, 2);

  await context.setOffline(false);

  // One whole litre is two steps; a lost send would leave no entry, a
  // duplicated send would show four steps instead of two.
  await expect
    .poll(() => serverQuantity(request, credentials.token, milk.slug), { timeout: syncTimeout })
    .toBe(2);

  // A reload forces another full sync round: a fresh server read, a fresh
  // snapshot merge and a render. The quantity must still be two, so a late
  // duplicate ack or replay is caught even if the first poll already saw two.
  await page.reload();
  await expectCartQuantity(page, milk, 2, syncTimeout);
  await expect
    .poll(() => serverQuantity(request, credentials.token, milk.slug), { timeout: syncTimeout })
    .toBe(2);
});
