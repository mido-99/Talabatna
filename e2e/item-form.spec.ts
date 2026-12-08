import { createFamily, openTab, seedItem } from './support/app';
import { ownerName, syncTimeout } from './support/config';
import { expect, skipWithoutDatabase, test } from './support/fixtures';
import { strings } from '../shared/strings';

skipWithoutDatabase();

test('a new item can be created, asked into the Cart, and edited', async ({ browser, phones }) => {
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await openTab(page, 'add');

  await page.getByRole('button', { name: strings.addNewItemTop, exact: true }).click();
  await page.getByLabel(strings.settingsCatalogName).fill('قشطة');
  await page.getByRole('button', { name: strings.addMore, exact: true }).click();
  await page.getByRole('button', { name: strings.itemFormSave }).click();
  await page.getByRole('button', { name: strings.itemFormAskYes }).click();
  await expect(page.getByText(strings.addCreated)).toBeVisible();

  // The new item reaches the Cart through the next sync.
  await openTab(page, 'cart');
  await expect(page.getByText('قشطة')).toBeVisible({ timeout: syncTimeout });

  // Edit a seeded item for the whole Family.
  const milk = seedItem('milk');
  await openTab(page, 'add');
  await page
    .getByRole('button', { name: `${strings.addEditItem} ${milk.name}`, exact: true })
    .click();
  await page.getByLabel(strings.settingsCatalogName).fill('لبن بلدي');
  await page.getByRole('button', { name: strings.itemFormSave }).click();
  await expect(page.getByText('لبن بلدي')).toBeVisible({ timeout: syncTimeout });
});

test('back closes the item form', async ({ browser, phones }) => {
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await openTab(page, 'add');
  await page.getByRole('button', { name: strings.addNewItemTop, exact: true }).click();
  await expect(page.getByRole('dialog', { name: strings.itemFormNewTitle })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog', { name: strings.itemFormNewTitle })).toHaveCount(0);
});
