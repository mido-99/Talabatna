import { strings } from '../shared/strings';
import {
  addFromAddPage,
  cartCard,
  closeDetail,
  createFamily,
  expectPressed,
  openDetail,
  openTab,
  seedItem,
  serverQuantity,
} from './support/app';
import { ownerName, syncTimeout } from './support/config';
import { expect, skipWithoutDatabase, test } from './support/fixtures';

skipWithoutDatabase();

function removeMessage(name: string): string {
  return strings.removeToast.replace('{name}', name);
}

test('delete then undo restores the note', async ({ browser, phones }) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  const note = 'من الفرن اللي بره';
  let dialog = await openDetail(page, tomato);
  await dialog.getByLabel(strings.detailNote).fill(note);
  await dialog.getByRole('button', { name: strings.detailSaveNote, exact: true }).click();
  await closeDetail(dialog);
  await expect(cartCard(page, tomato.slug)).toContainText(note);

  dialog = await openDetail(page, tomato);
  await dialog.getByRole('button', { name: strings.detailDelete, exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(cartCard(page, tomato.slug)).toBeHidden();
  // The only Cart entry is hidden, so the empty-cart screen shows at once.
  await expect(page.getByText(strings.cartEmptyTitle)).toBeVisible();
  const toast = page.getByText(removeMessage(tomato.name));
  await expect(toast).toBeVisible();

  await page.getByRole('button', { name: strings.removeUndo, exact: true }).click();

  await expect(cartCard(page, tomato.slug)).toBeVisible();
  await expect(page.getByText(strings.cartEmptyTitle)).toBeHidden();
  await expect(toast).toBeHidden();
  await expect(cartCard(page, tomato.slug)).toContainText(note);
  dialog = await openDetail(page, tomato);
  await expect(dialog.getByLabel(strings.detailNote)).toHaveValue(note);
});

test('delete commits after 3 seconds', async ({ browser, phones, request }) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  const { credentials } = await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');
  await expect
    .poll(() => serverQuantity(request, credentials.token, tomato.slug), { timeout: syncTimeout })
    .not.toBeNull();

  const dialog = await openDetail(page, tomato);
  await dialog.getByRole('button', { name: strings.detailDelete, exact: true }).click();
  const toast = page.getByText(removeMessage(tomato.name));
  await expect(toast).toBeVisible();
  await expect(cartCard(page, tomato.slug)).toBeHidden();

  await page.waitForTimeout(1_500);
  await expect(toast).toBeVisible();
  expect(await serverQuantity(request, credentials.token, tomato.slug)).not.toBeNull();

  await expect(toast).toBeHidden({ timeout: 5_000 });
  await expect
    .poll(() => serverQuantity(request, credentials.token, tomato.slug), { timeout: syncTimeout })
    .toBeNull();
});

test('tab switch keeps the toast', async ({ browser, phones, request }) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  const { credentials } = await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  const dialog = await openDetail(page, tomato);
  await dialog.getByRole('button', { name: strings.detailDelete, exact: true }).click();

  await openTab(page, 'add');
  const toast = page.getByText(removeMessage(tomato.name));
  await expect(toast).toBeVisible();

  // The Add page must not offer the hidden entry as already in the Cart.
  await page.getByRole('searchbox', { name: strings.addSearch }).fill(tomato.name);
  await expect(page.getByText(strings.addInCart, { exact: false })).toHaveCount(0);

  await expect(toast).toBeHidden({ timeout: 5_000 });
  await expect
    .poll(() => serverQuantity(request, credentials.token, tomato.slug), { timeout: syncTimeout })
    .toBeNull();

  await openTab(page, 'cart');
  await expect(page.getByText(strings.cartEmptyTitle)).toBeVisible();
});

test('toast does not overlap the finish bar', async ({ browser, phones }) => {
  const tomato = seedItem('tomato');
  const onion = seedItem('onion');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await addFromAddPage(page, onion);
  await openTab(page, 'cart');

  const tomatoDialog = await openDetail(page, tomato);
  await tomatoDialog.getByRole('button', { name: strings.detailBought, exact: true }).click();
  await expectPressed(tomatoDialog, strings.detailBought, true);
  await closeDetail(tomatoDialog);

  const dialog = await openDetail(page, onion);
  await dialog.getByRole('button', { name: strings.detailDelete, exact: true }).click();
  const toast = page.getByText(removeMessage(onion.name));
  await expect(toast).toBeVisible();

  // The hidden entry is the only needed one, so it leaves the Share count too.
  await expect(page.getByRole('button', { name: strings.cartShare, exact: true })).toBeDisabled();

  const toastBox = await toast.boundingBox();
  const barBox = await page
    .getByRole('button', { name: strings.cartFinish, exact: true })
    .locator('..')
    .locator('..')
    .boundingBox();
  if (toastBox === null || barBox === null) {
    throw new Error('expected both the remove toast and the FinishBar to be laid out');
  }
  expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(barBox.y);
});

test('finish trip flushes a pending remove', async ({ browser, phones, request }) => {
  const tomato = seedItem('tomato');
  const onion = seedItem('onion');
  const { page } = await phones.open(browser);
  const { credentials } = await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await addFromAddPage(page, onion);
  await openTab(page, 'cart');

  const tomatoDialog = await openDetail(page, tomato);
  await tomatoDialog.getByRole('button', { name: strings.detailBought, exact: true }).click();
  await expectPressed(tomatoDialog, strings.detailBought, true);
  await closeDetail(tomatoDialog);

  const onionDialog = await openDetail(page, onion);
  await onionDialog.getByRole('button', { name: strings.detailBought, exact: true }).click();
  await expectPressed(onionDialog, strings.detailBought, true);
  await closeDetail(onionDialog);

  // Remove the Bought entry: the pending remove is flushed by the finish tap.
  const tomatoAgain = await openDetail(page, tomato);
  await tomatoAgain.getByRole('button', { name: strings.detailDelete, exact: true }).click();
  const toast = page.getByText(removeMessage(tomato.name));
  await expect(toast).toBeVisible();

  await page.getByRole('button', { name: strings.cartFinish, exact: true }).click();
  await page.getByRole('button', { name: strings.cartFinishConfirm, exact: true }).click();

  // The flush runs with the finish tap, so the toast is gone long before its 3s.
  await expect(toast).toBeHidden({ timeout: 1_500 });
  await expect(page.getByText(strings.cartEmptyTitle)).toBeVisible();
  await expect(cartCard(page, tomato.slug)).toBeHidden();
  await expect
    .poll(() => serverQuantity(request, credentials.token, tomato.slug), { timeout: syncTimeout })
    .toBeNull();
  await expect
    .poll(() => serverQuantity(request, credentials.token, onion.slug), { timeout: syncTimeout })
    .toBeNull();
});

test('adding an item again during the undo window keeps it when its Unit was changed', async ({
  browser,
  phones,
  request,
}) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  const { credentials } = await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  const dialog = await openDetail(page, tomato);
  await dialog.getByRole('button', { name: strings.unitBox, exact: true }).click();
  await dialog.getByRole('button', { name: strings.detailDelete, exact: true }).click();
  const toast = page.getByText(removeMessage(tomato.name));
  await expect(toast).toBeVisible();

  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');
  await expect(cartCard(page, tomato.slug)).toBeVisible();

  await page.waitForTimeout(3_500);
  await expect(cartCard(page, tomato.slug)).toBeVisible();
  await expect
    .poll(() => serverQuantity(request, credentials.token, tomato.slug), { timeout: syncTimeout })
    .not.toBeNull();
});
