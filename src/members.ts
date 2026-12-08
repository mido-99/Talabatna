import { strings } from '../shared/strings';

/** Member names for a Cart entry's contributors, skipping removed Members. */
export function contributorNames(
  contributors: readonly string[],
  members: ReadonlyMap<string, string>,
): string {
  return contributors
    .map((id) => members.get(id) ?? '')
    .filter((name) => name !== '')
    .join(strings.cartNamesSeparator);
}
