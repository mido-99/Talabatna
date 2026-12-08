import type { Locator, Page } from '@playwright/test';
import { strings } from '../shared/strings';
import { createFamily, joinFamily, openSettings, seedItem } from './support/app';
import { expect, skipWithoutDatabase, test } from './support/fixtures';
import { guestName, ownerName, renamedOwner, syncTimeout } from './support/config';

skipWithoutDatabase();

test('a name edit shows on the other phone after sync', async ({ browser, phones }) => {
  const first = await phones.open(browser);
  const { link } = await createFamily(first.page, ownerName);
  const second = await phones.open(browser);
  await joinFamily(second.page, link, guestName);

  // The second phone opens Settings before the rename, so the new name has to
  // arrive through the sync snapshot, not through a fresh fetch.
  const secondSettings = await openSettings(second.page);
  await expect(secondSettings.getByText(ownerName, { exact: true })).toBeVisible();

  const firstSettings = await openSettings(first.page);
  await firstSettings.getByTestId('settings-name-edit').click();
  await firstSettings.getByLabel(strings.settingsName).fill(renamedOwner);
  await firstSettings.getByRole('button', { name: strings.settingsSave, exact: true }).click();
  await expect(firstSettings.getByText(strings.settingsNameSaved)).toBeVisible();

  await expect(secondSettings.getByText(renamedOwner, { exact: true })).toBeVisible({
    timeout: syncTimeout,
  });
});

test('a joined phone sees the saved Family link without regenerating', async ({
  browser,
  phones,
}) => {
  const first = await phones.open(browser);
  const { link } = await createFamily(first.page, ownerName);
  const second = await phones.open(browser);
  await joinFamily(second.page, link, guestName);

  const settings = await openSettings(second.page);
  await expect(settings.getByLabel(strings.familyLink)).toHaveValue(link);
  await expect(
    settings.getByRole('button', { name: strings.settingsLinkShare, exact: true }),
  ).toBeVisible();
  await expect(settings.getByText(strings.settingsLinkWarning)).toHaveCount(0);
});

test('removing a Member signs that phone out to the Create screen', async ({ browser, phones }) => {
  const first = await phones.open(browser);
  const { link } = await createFamily(first.page, ownerName);
  const second = await phones.open(browser);
  await joinFamily(second.page, link, guestName);

  const firstSettings = await openSettings(first.page);
  await expect(firstSettings.getByText(guestName, { exact: true })).toBeVisible();
  await firstSettings
    .getByRole('button', { name: `${strings.settingsRemove} ${guestName}`, exact: true })
    .click();
  await firstSettings
    .getByRole('button', { name: strings.settingsRemoveConfirm, exact: true })
    .click();
  await expect(firstSettings.getByText(guestName, { exact: true })).toBeHidden();

  await expect(second.page.getByRole('heading', { name: strings.createFamily })).toBeVisible({
    timeout: syncTimeout,
  });

  // A revoked phone is emptied, not just sent back: a reload stays on Create.
  await second.page.reload();
  await expect(second.page.getByRole('heading', { name: strings.createFamily })).toBeVisible();
});

test('the last Member cannot be removed', async ({ browser, phones }) => {
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);

  const settings = await openSettings(page);
  await expect(settings.getByText(strings.settingsLastMember).first()).toBeVisible();
  await expect(
    settings.getByRole('button', { name: strings.settingsLeave, exact: true }),
  ).toBeDisabled();
  await expect(
    settings.getByRole('button', { name: `${strings.settingsRemove} ${ownerName}`, exact: true }),
  ).toHaveCount(0);
});

test('a Catalog item can be hidden and restored', async ({ browser, phones }) => {
  const potato = seedItem('potato');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);

  const settings = await openSettings(page);
  await settings.getByLabel(strings.settingsCatalogSearch).fill(potato.name);

  const visibleGroup = catalogGroup(page, strings.settingsCatalogItems);
  const hiddenGroup = catalogGroup(page, strings.settingsCatalogHidden);
  // Match the item's own name exactly; another seeded name contains this one.
  const potatoRow = (group: Locator) =>
    group.locator('li').filter({ has: page.getByText(potato.name, { exact: true }) });

  await potatoRow(visibleGroup)
    .getByRole('button', { name: strings.settingsCatalogHide, exact: true })
    .click();
  await expect(settings.getByText(strings.settingsCatalogQueued)).toBeVisible();
  await expect(potatoRow(hiddenGroup)).toBeVisible({ timeout: syncTimeout });
  await expect(potatoRow(visibleGroup)).toHaveCount(0);

  await potatoRow(hiddenGroup)
    .getByRole('button', { name: strings.settingsCatalogRestore, exact: true })
    .click();
  await expect(hiddenGroup.getByText(strings.settingsCatalogHiddenEmpty)).toBeVisible({
    timeout: syncTimeout,
  });
  await expect(potatoRow(visibleGroup)).toBeVisible();
});

test('leaving clears the device', async ({ browser, phones }) => {
  const first = await phones.open(browser);
  const { link } = await createFamily(first.page, ownerName);
  const second = await phones.open(browser);
  await joinFamily(second.page, link, guestName);

  const settings = await openSettings(second.page);
  const leave = settings.getByRole('button', { name: strings.settingsLeave, exact: true });
  await expect(leave).toBeEnabled();
  await leave.click();
  await settings.getByRole('button', { name: strings.settingsLeaveConfirm, exact: true }).click();

  await expect(second.page.getByRole('heading', { name: strings.createFamily })).toBeVisible();
  await second.page.reload();
  await expect(second.page.getByRole('heading', { name: strings.createFamily })).toBeVisible();
});

/**
 * The Settings page renders the Catalog manager as sections whose headings
 * carry a count, so only the leading title is matched. The group section is
 * the heading's own parent; filtering ancestor sections would also match the
 * enclosing Catalog section that holds every group.
 */
function catalogGroup(page: Page, title: string): Locator {
  return page.getByRole('heading', { name: new RegExp(`^${escapeRegExp(title)}`) }).locator('..');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
