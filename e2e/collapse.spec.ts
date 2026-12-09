import { arabicCount } from '../src/quantity';
import { strings } from '../shared/strings';
import {
  addFromAddPage,
  createFamily,
  dragCard,
  expandLater,
  openTab,
  seedCategory,
  seedCategoryItems,
  seedItem,
} from './support/app';
import { expect, skipWithoutDatabase, test } from './support/fixtures';
import { ownerName } from './support/config';

skipWithoutDatabase();

function hexToRgb(hex: string): string {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  return `rgb(${channels.join(', ')})`;
}

test('cart category collapses by tapping the title', async ({ browser, phones }) => {
  const tomato = seedItem('tomato');
  const category = seedCategory(tomato.category);
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  const card = page.getByTestId(`cart-card-${tomato.slug}`);
  const header = page.getByRole('button', { name: new RegExp(`^${category.name}`) });
  await expect(card).toBeVisible();
  await expect(header).toContainText(arabicCount(1));

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(card).toBeHidden();
  await expect(header).toContainText(arabicCount(1));

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await expect(card).toBeVisible();
});

test('add category collapses and keeps its count', async ({ browser, phones }) => {
  const tomato = seedItem('tomato');
  const category = seedCategory(tomato.category);
  const itemCount = seedCategoryItems(category.slug).length;
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await openTab(page, 'add');

  const header = page.getByRole('button', { name: new RegExp(`^${category.name}`) });
  const card = page.locator('section').filter({ has: header });
  const row = page.getByRole('button', {
    name: `${strings.addAction} ${tomato.name}`,
    exact: true,
  });
  await expect(card).toHaveCSS('background-color', hexToRgb(category.color));
  await expect(row).toBeVisible();
  await expect(header).toContainText(arabicCount(itemCount));

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(row).toBeHidden();
  await expect(header).toContainText(arabicCount(itemCount));

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await expect(row).toBeVisible();
});

test('later opens through its header', async ({ browser, phones }) => {
  const tomato = seedItem('tomato');
  const { page } = await phones.open(browser);
  await createFamily(page, ownerName);
  await addFromAddPage(page, tomato);
  await openTab(page, 'cart');

  await dragCard(page, tomato.slug, -72);

  const card = page.getByTestId(`cart-card-${tomato.slug}`);
  const header = page.getByRole('button', { name: new RegExp(`^${strings.cartLater}`) });
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(card).toBeHidden();

  await expandLater(page);
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await expect(card).toBeVisible();

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(card).toBeHidden();
});
