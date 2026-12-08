import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from './_db.js';
import { HttpError } from './_http.js';
import { member, pushSubscription } from './_schema.js';
import { bumpVersion } from './_version.js';

/**
 * Revokes one active Member and its push subscriptions in one transaction.
 * Locking the active rows makes two concurrent removals serialise, so the
 * Family can never end up with zero Members.
 */
export async function revokeMember(familyId: number, memberId: string): Promise<void> {
  await getDb().transaction(async (transaction) => {
    const active = await transaction
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.familyId, familyId), isNull(member.revokedAt)))
      .for('update');

    if (!active.some((row) => row.id === memberId)) {
      throw new HttpError(404, 'member_not_found');
    }
    if (active.length <= 1) {
      throw new HttpError(409, 'last_member');
    }

    await transaction.update(member).set({ revokedAt: new Date() }).where(eq(member.id, memberId));
    await transaction.delete(pushSubscription).where(eq(pushSubscription.memberId, memberId));
    await bumpVersion(transaction);
  });
}
