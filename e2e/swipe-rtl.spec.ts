import type { Locator } from '@playwright/test';
import { strings } from '../shared/strings';
import {
  addFromAddPage,
  cartCard,
  closeDetail,
  closeSettings,
  createFamily,
  dragCard,
  expandLater,
  expectPressed,
  openDetail,
  openSettings,
  openTab,
  seedItem,
} from './support/app';
import { expect, skipWithoutDatabase, test } from './support/fixtures';
import { ownerName } from './support/config';

skipWithoutDatabase();

async function chooseSwipeAction(settings: Locator, row: string, action: string): Promise<void> {
  const group = settings.getByRole('group', { name: row });
  const choice = group.getByRole('button', { name: action, exact: true });
  await choice.click();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
}

test('default actions: a right drag is Bought, a left drag is Later, and a second Bought swipe undoes it', async ({
  browser,
  phones,
}) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  await dragCard(page, tomato.slug, 72);
  let dialog = await openDetail(page, tomato);
  await expectPressed(dialog, strings.detailBought, true);
  await closeDetail(dialog);

  // Swiping Bought again undoes it back to needed.
  await dragCard(page, tomato.slug, 72);
  dialog = await openDetail(page, tomato);
  await expectPressed(dialog, strings.detailBought, false);
  await expectPressed(dialog, strings.detailLater, false);
  await closeDetail(dialog);

  await dragCard(page, tomato.slug, -72);
  await expandLater(page);
  dialog = await openDetail(page, tomato);
  await expectPressed(dialog, strings.detailLater, true);
  await closeDetail(dialog);
});

test('choosing right Later and left Bought keeps the card under the finger', async ({
  browser,
  phones,
}) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  const settings = await openSettings(page);
  await chooseSwipeAction(settings, strings.settingsSwipeRight, strings.detailLater);
  await chooseSwipeAction(settings, strings.settingsSwipeLeft, strings.detailBought);
  await closeSettings(settings);

  // The card follows the finger to the right, but right now means Later.
  await dragCard(page, tomato.slug, 72);
  await expandLater(page);
  let dialog = await openDetail(page, tomato);
  await expectPressed(dialog, strings.detailLater, true);
  await expectPressed(dialog, strings.detailBought, false);
  await closeDetail(dialog);

  // The physical direction is still what the card follows; now left is Bought.
  await dragCard(page, tomato.slug, -72);
  dialog = await openDetail(page, tomato);
  await expectPressed(dialog, strings.detailBought, true);
  await closeDetail(dialog);
});

test('a remove side removes with undo', async ({ browser, phones }) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  // Bought first, so the remove provably works from a Bought card too.
  await dragCard(page, tomato.slug, 72);
  const dialog = await openDetail(page, tomato);
  await expectPressed(dialog, strings.detailBought, true);
  await closeDetail(dialog);

  const settings = await openSettings(page);
  await chooseSwipeAction(settings, strings.settingsSwipeRight, strings.swipeActionRemove);
  await closeSettings(settings);

  await dragCard(page, tomato.slug, 72);

  const toast = page.getByText(strings.removeToast.replace('{name}', tomato.name));
  await expect(toast).toBeVisible();
  await expect(cartCard(page, tomato.slug)).toBeHidden();

  await page.getByRole('button', { name: strings.removeUndo, exact: true }).click();

  await expect(cartCard(page, tomato.slug)).toBeVisible();
  await expect(toast).toBeHidden();
});

test('a none side snaps back and a tap still opens the sheet', async ({ browser, phones }) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  const settings = await openSettings(page);
  await chooseSwipeAction(settings, strings.settingsSwipeRight, strings.swipeActionNone);
  await closeSettings(settings);

  const card = cartCard(page, tomato.slug);
  const before = await card.boundingBox();
  if (before === null) {
    throw new Error(`Cart card "${tomato.slug}" has no bounding box`);
  }
  await dragCard(page, tomato.slug, 72);

  await expect
    .poll(async () => {
      const after = await card.boundingBox();
      return after !== null && Math.abs(after.x - before.x) <= 1;
    })
    .toBe(true);
  // The drag still suppresses its own click, so no sheet opened.
  await expect(page.getByRole('dialog', { name: tomato.name })).toHaveCount(0);

  const dialog = await openDetail(page, tomato);
  await expectPressed(dialog, strings.detailBought, false);
  await expectPressed(dialog, strings.detailLater, false);
  await closeDetail(dialog);
});

test('the detail-sheet Bought and Later buttons give the same result as the swipes', async ({
  browser,
  phones,
}) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  const dialog = await openDetail(page, tomato);

  await dialog.getByRole('button', { name: strings.detailBought, exact: true }).click();
  await expectPressed(dialog, strings.detailBought, true);

  await dialog.getByRole('button', { name: strings.detailLater, exact: true }).click();
  await expectPressed(dialog, strings.detailLater, true);
  await expectPressed(dialog, strings.detailBought, false);

  await dialog.getByRole('button', { name: strings.detailNeeded, exact: true }).click();
  await expectPressed(dialog, strings.detailBought, false);
  await expectPressed(dialog, strings.detailLater, false);
  await expect(dialog.getByRole('button', { name: strings.detailNeeded, exact: true })).toHaveCount(
    0,
  );

  await closeDetail(dialog);
});
