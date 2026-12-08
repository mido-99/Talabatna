import { isSingleEmoji } from '../shared/catalog';
import { units } from '../shared/units';

const kebabCase = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const arabicOnly = /^[\p{Script=Arabic}\s]+$/u;
const hexColor = /^#[0-9a-f]{6}$/i;
const unitIds = new Set<string>(units.map((unit) => unit.id));
const minItems = 140;
const maxItems = 170;

/**
 * Checks the bundled Catalog asset: ten Categories, stable unique slugs,
 * Arabic-only names, fixed Units and one emoji per item. Returns one line per
 * problem so a failing test points at the offending field.
 */
export function validateSeed(value: unknown): string[] {
  if (!isRecord(value)) {
    return ['seed must be an object'];
  }

  const errors: string[] = [];
  const categorySlugs = validateCategories(value.categories, errors);
  validateItems(value.items, categorySlugs, errors);
  return errors;
}

function validateCategories(value: unknown, errors: string[]): Set<string> {
  if (!Array.isArray(value)) {
    errors.push('categories must be an array');
    return new Set();
  }
  if (value.length !== 10) {
    errors.push(`expected exactly 10 categories, found ${value.length}`);
  }

  const slugs = new Set<string>();
  value.forEach((entry, index) => {
    const label = `category[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${label} must be an object`);
      return;
    }
    validateSlug(entry.slug, `${label}.slug`, slugs, errors);
    validateArabicName(entry.name, `${label}.name`, errors);
    if (typeof entry.color !== 'string' || !hexColor.test(entry.color)) {
      errors.push(`${label}.color must be a lowercase #rrggbb colour`);
    }
    if (typeof entry.sortOrder !== 'number' || !Number.isInteger(entry.sortOrder)) {
      errors.push(`${label}.sortOrder must be an integer`);
    }
  });
  return slugs;
}

function validateItems(value: unknown, categorySlugs: Set<string>, errors: string[]): void {
  if (!Array.isArray(value)) {
    errors.push('items must be an array');
    return;
  }
  if (value.length < minItems || value.length > maxItems) {
    errors.push(`expected ${minItems}-${maxItems} items, found ${value.length}`);
  }

  const slugs = new Set<string>();
  value.forEach((entry, index) => {
    const label = `item[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${label} must be an object`);
      return;
    }
    validateSlug(entry.slug, `${label}.slug`, slugs, errors);
    validateArabicName(entry.name, `${label}.name`, errors);
    validateAliases(entry.aliases, `${label}.aliases`, errors);

    if (typeof entry.category !== 'string' || !categorySlugs.has(entry.category)) {
      errors.push(`${label}.category must reference a category slug`);
    }
    if (typeof entry.emoji !== 'string' || !isSingleEmoji(entry.emoji)) {
      errors.push(`${label}.emoji must be one emoji`);
    }
    if (typeof entry.unit !== 'string' || !unitIds.has(entry.unit)) {
      errors.push(`${label}.unit must be one of the fixed units`);
    }
  });
}

function validateSlug(value: unknown, label: string, seen: Set<string>, errors: string[]): void {
  if (typeof value !== 'string' || !kebabCase.test(value)) {
    errors.push(`${label} must be ASCII kebab-case`);
    return;
  }
  if (value.startsWith('custom-')) {
    errors.push(`${label} "${value}" uses the reserved custom- prefix`);
  }
  if (seen.has(value)) {
    errors.push(`${label} "${value}" is duplicated`);
  }
  seen.add(value);
}

function validateArabicName(value: unknown, label: string, errors: string[]): void {
  if (typeof value !== 'string' || value.trim() === '' || !arabicOnly.test(value)) {
    errors.push(`${label} must be Arabic-only text`);
  }
}

function validateAliases(value: unknown, label: string, errors: string[]): void {
  if (!Array.isArray(value)) {
    errors.push(`${label} must be an array`);
    return;
  }
  value.forEach((alias, index) => validateArabicName(alias, `${label}[${index}]`, errors));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
