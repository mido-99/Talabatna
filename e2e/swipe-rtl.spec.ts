import { strings } from '../shared/strings';
import {
  addFromAddPage,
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

test('default mapping: a right drag is Bought, a left drag is Later, and a second Bought swipe undoes it', async ({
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

test('flipped mapping keeps the card under the finger and swaps the meaning', async ({
  browser,
  phones,
}) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  const settings = await openSettings(page);
  const swipeGroup = settings.getByRole('group', { name: strings.settingsSwipe });
  await swipeGroup.getByRole('button', { name: strings.settingsSwipeFlipped, exact: true }).click();
  await expect(
    swipeGroup.getByRole('button', { name: strings.settingsSwipeFlipped, exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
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
