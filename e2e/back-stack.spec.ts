import { createFamily, openTab } from './support/app';
import { ownerName, readyPath } from './support/config';
import { expect, skipWithoutDatabase, test } from './support/fixtures';
import { strings } from '../shared/strings';

skipWithoutDatabase();

test('back walks the opened screens and asks twice before leaving', async ({ browser, phones }) => {
  const { page } = await phones.open(browser);
  // A page before the app, so a final back has somewhere to go.
  await page.goto(readyPath);
  await createFamily(page, ownerName);

  const search = page.getByLabel(strings.addSearch);
  const settings = page.getByRole('button', { name: strings.settings });

  await openTab(page, 'add');
  await expect(search).toBeVisible();
  await page.goBack();
  await expect(search).toHaveCount(0);

  await openTab(page, 'add');
  await settings.click();
  await expect(page.getByRole('button', { name: strings.close, exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: strings.close, exact: true })).toHaveCount(0);
  await expect(search).toBeVisible();
  await page.goBack();
  await expect(search).toHaveCount(0);

  // At the Cart with nothing open: the first back only asks.
  await page.goBack();
  await expect(page.getByText(strings.backAgainToExit)).toBeVisible();
  await expect(page).toHaveURL(/localhost:\d+\/$/);

  // The second back leaves the app.
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${readyPath}$`));
});
