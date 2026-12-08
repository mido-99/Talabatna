import { fold } from '../shared/fold';
import type { Cart } from '../shared/reducer';
import { strings } from '../shared/strings';
import type { CatalogView } from './catalogView';
import { quantityLabel } from './quantity';

export interface ShareLine {
  readonly name: string;
  readonly quantity: string;
  readonly category: string;
}

/** The Cart entries still needed, ordered by Category then name. */
export function neededShareLines(cart: Cart, catalog: CatalogView): ShareLine[] {
  const categoriesBySlug = new Map(catalog.categories.map((category) => [category.slug, category]));
  const ranked: { sortOrder: number; line: ShareLine }[] = [];

  for (const entry of cart.values()) {
    if (entry.state !== 'needed') {
      continue;
    }
    const item = catalog.items.get(entry.item);
    if (item === undefined) {
      continue;
    }
    const category = categoriesBySlug.get(item.categorySlug);
    if (category === undefined) {
      continue;
    }
    ranked.push({
      sortOrder: category.sortOrder,
      line: {
        name: item.name,
        quantity: quantityLabel(entry.unit, entry.qtySteps),
        category: category.name,
      },
    });
  }

  return ranked
    .sort(
      (first, second) =>
        first.sortOrder - second.sortOrder ||
        fold(first.line.name).localeCompare(fold(second.line.name), 'ar'),
    )
    .map(({ line }) => line);
}

/** WhatsApp message text: the Cart grouped by Category, one line per item. */
export function buildShareText(lines: readonly ShareLine[]): string {
  if (lines.length === 0) {
    return strings.shareHeader;
  }

  const groups = new Map<string, ShareLine[]>();
  for (const line of lines) {
    const group = groups.get(line.category);
    if (group === undefined) {
      groups.set(line.category, [line]);
    } else {
      group.push(line);
    }
  }

  const output: string[] = [strings.shareHeader];
  for (const [category, group] of groups) {
    output.push('', `${category}:`);
    for (const line of group) {
      output.push(`- ${line.name}: ${line.quantity}`);
    }
  }
  return output.join('\n');
}

export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
