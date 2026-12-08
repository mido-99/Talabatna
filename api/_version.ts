import { eq, sql } from 'drizzle-orm';
import type { Transaction } from './_db';
import { meta } from './_schema';

/**
 * Advances the Family version inside the caller's transaction, so a snapshot
 * read at version N never observes a change that committed after N.
 */
export async function bumpVersion(transaction: Transaction): Promise<void> {
  await transaction
    .update(meta)
    .set({ version: sql`${meta.version} + 1` })
    .where(eq(meta.id, 1));
}
