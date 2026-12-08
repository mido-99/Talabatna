import {
  addFromAddPage,
  createFamily,
  expectCartQuantity,
  joinFamily,
  openTab,
  seedItem,
  serverQuantity,
} from './support/app';
import { expect, skipWithoutDatabase, test } from './support/fixtures';
import { guestName, ownerName, syncTimeout } from './support/config';

skipWithoutDatabase();

test('two phones adding the same item end with the summed quantity on both', async ({
  browser,
  phones,
  request,
}) => {
  const milk = seedItem('milk');

  const first = await phones.open(browser);
  const { link, credentials: firstCredentials } = await createFamily(first.page, ownerName);

  const second = await phones.open(browser);
  const secondCredentials = await joinFamily(second.page, link, guestName);

  await addFromAddPage(first.page, milk);
  await addFromAddPage(second.page, milk);

  // Each phone added one litre (two steps), so the entry must hold four.
  await expect
    .poll(() => serverQuantity(request, firstCredentials.token, milk.slug), {
      timeout: syncTimeout,
    })
    .toBe(4);
  await expect
    .poll(() => serverQuantity(request, secondCredentials.token, milk.slug), {
      timeout: syncTimeout,
    })
    .toBe(4);

  for (const phone of [first, second]) {
    await openTab(phone.page, 'cart');
    await expectCartQuantity(phone.page, milk, 4, syncTimeout);
  }
});
