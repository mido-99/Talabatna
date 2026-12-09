/**
 * Real-screen flows shared by the specs. Every helper drives the app the way a
 * phone does: no mocking, no direct Dexie or API shortcuts except where a spec
 * deliberately reads the server snapshot to prove what reached it.
 */

import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import type { CatalogItem } from '../../shared/catalog';
import { opsVersion } from '../../shared/ops';
import { strings } from '../../shared/strings';
import { quantityLabel } from '../../src/quantity';
import { appUrl, resetPath, setupKey } from './config';

export { seedCategory, seedCategoryItems, seedItem } from './catalog';

export interface Phone {
  readonly context: BrowserContext;
  readonly page: Page;
}

export interface Credentials {
  readonly token: string;
  readonly memberId: string;
}

interface JoinBody {
  readonly token: string;
  readonly member: { readonly id: string };
}

interface SyncSnapshot {
  readonly snapshot: {
    readonly cart: readonly { readonly item: string; readonly qtySteps: number }[];
  } | null;
}

export async function resetDatabase(request: APIRequestContext): Promise<void> {
  const response = await request.post(resetPath);
  if (!response.ok()) {
    throw new Error(`database reset failed with ${response.status()}`);
  }
}

export async function openPhone(browser: Browser): Promise<Phone> {
  const context = await browser.newContext({
    baseURL: appUrl,
    viewport: { width: 412, height: 915 },
  });
  const page = await context.newPage();
  return { context, page };
}

/** Captures the device token from the join response without logging it. */
export function watchJoin(page: Page): Promise<Credentials> {
  return page
    .waitForResponse(
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/join',
    )
    .then(async (response) => {
      const body = (await response.json()) as JoinBody;
      return { token: body.token, memberId: body.member.id };
    });
}

export async function createFamily(
  page: Page,
  name: string,
): Promise<{ link: string; credentials: Credentials }> {
  await page.goto('/');
  await page.getByLabel(strings.setupKey).fill(setupKey);
  await page.getByLabel(strings.yourName).fill(name);
  await page.getByRole('button', { name: strings.createAction }).click();

  const linkField = page.getByLabel(strings.familyLink);
  await expect(linkField).toBeVisible();
  const link = await linkField.inputValue();

  const joined = watchJoin(page);
  await page.getByRole('button', { name: strings.continueAction }).click();
  await expect(cartTab(page)).toBeVisible();
  return { link, credentials: await joined };
}

export async function joinFamily(page: Page, link: string, name: string): Promise<Credentials> {
  const joined = watchJoin(page);
  try {
    await page.goto(link);
  } catch {
    // The Family link is a secret; never surface the failing URL.
    throw new Error('could not open the Family link');
  }
  await page.getByLabel(strings.yourName).fill(name);
  await page.getByRole('button', { name: strings.joinAction }).click();
  await expect(cartTab(page)).toBeVisible();
  return joined;
}

function cartTab(page: Page): Locator {
  return page.getByRole('button', { name: strings.cartTab, exact: true });
}

export async function openTab(page: Page, tab: 'cart' | 'add'): Promise<void> {
  const name = tab === 'cart' ? strings.cartTab : strings.addTab;
  await page.getByRole('button', { name, exact: true }).click();
}

/** Searches the Catalog on the Add page and taps the item's own add button. */
export async function addFromAddPage(page: Page, item: CatalogItem): Promise<void> {
  await openTab(page, 'add');
  // The results section reuses the search label, so target the search box itself.
  await page.getByRole('searchbox', { name: strings.addSearch }).fill(item.name);
  await page
    .getByRole('button', { name: `${strings.addAction} ${item.name}`, exact: true })
    .click();
  await expect(page.getByText(strings.toastAdded, { exact: true })).toBeVisible();
}

export function cartCard(page: Page, slug: string): Locator {
  return page.getByTestId(`cart-card-${slug}`);
}

export async function expectCartQuantity(
  page: Page,
  item: CatalogItem,
  steps: number,
  timeout?: number,
): Promise<void> {
  const card = cartCard(page, item.slug);
  await expect(card).toBeVisible({ timeout });
  await expect(card).toContainText(quantityLabel(item.unit, steps), { timeout });
}

/**
 * Drags a Cart card with real mouse pointer events. Asserts mid-drag that the
 * patch moved with the finger: its bounding box shifted by about `dx` and in
 * the drag's physical direction, which holds in both swipe mappings, then
 * releases.
 */
export async function dragCard(page: Page, slug: string, dx: number): Promise<void> {
  const card = cartCard(page, slug);
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  if (box === null) {
    throw new Error(`Cart card "${slug}" has no bounding box`);
  }

  const startX = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX + dx, y, { steps: 8 });
  await expect
    .poll(async () => {
      const moved = await card.boundingBox();
      if (moved === null) {
        return false;
      }
      const shift = moved.x - box.x;
      return Math.abs(shift - dx) <= 8 && Math.sign(shift) === Math.sign(dx);
    })
    .toBe(true);
  await page.mouse.up();
}

export async function openDetail(page: Page, item: CatalogItem): Promise<Locator> {
  await cartCard(page, item.slug).getByRole('button').click();
  const dialog = page.getByRole('dialog', { name: item.name });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function closeDetail(dialog: Locator): Promise<void> {
  await dialog.getByRole('button', { name: strings.detailClose, exact: true }).click();
  await expect(dialog).toBeHidden();
}

export async function expectPressed(
  dialog: Locator,
  name: string,
  pressed: boolean,
): Promise<void> {
  await expect(dialog.getByRole('button', { name, exact: true })).toHaveAttribute(
    'aria-pressed',
    String(pressed),
  );
}

/**
 * Taps the Later header; its accessible name starts with the Later title,
 * followed by the count that stays visible while folded.
 */
export async function expandLater(page: Page): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${strings.cartLater}`) }).click();
}

function settingsDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: strings.settings });
}

export async function openSettings(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: strings.settings, exact: true }).click();
  const dialog = settingsDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function closeSettings(dialog: Locator): Promise<void> {
  await dialog.getByRole('button', { name: strings.close, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Reads the server-owned quantity through the real sync endpoint. */
export async function serverQuantity(
  request: APIRequestContext,
  token: string,
  slug: string,
): Promise<number | null> {
  const response = await request.post('/api/sync', {
    headers: { authorization: `Bearer ${token}` },
    // Omitting `since` makes the server answer with a full snapshot.
    data: { v: opsVersion, ops: [] },
  });
  if (!response.ok()) {
    throw new Error(`sync snapshot failed with ${response.status()}`);
  }
  const body = (await response.json()) as SyncSnapshot;
  const entry = body.snapshot?.cart.find((candidate) => candidate.item === slug);
  return entry?.qtySteps ?? null;
}
