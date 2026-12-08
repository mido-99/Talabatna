import { and, eq } from 'drizzle-orm';
import { requireMember } from './_auth';
import { generateSecret, hashSecret } from './_crypto';
import { getDb } from './_db';
import { errorResponse, json } from './_http';
import { family, familyLink } from './_schema';
import { bumpVersion } from './_version';

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireMember(request);
    const link = generateSecret();

    await getDb().transaction(async (transaction) => {
      await transaction.select({ id: family.id }).from(family).for('update');

      await transaction
        .update(familyLink)
        .set({ active: false })
        .where(and(eq(familyLink.familyId, session.family.id), eq(familyLink.active, true)));

      await transaction
        .insert(familyLink)
        .values({ familyId: session.family.id, secretHash: hashSecret(link) });

      await bumpVersion(transaction);
    });

    return json(200, { link });
  } catch (error) {
    return errorResponse(error);
  }
}
