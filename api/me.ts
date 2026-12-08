import { eq } from 'drizzle-orm';
import { requireMember } from './_auth';
import { getDb } from './_db';
import { errorResponse, HttpError, json, readJson } from './_http';
import { revokeMember } from './_membership';
import { readMemberName } from './_name';
import { member } from './_schema';
import { bumpVersion } from './_version';

export async function PATCH(request: Request): Promise<Response> {
  try {
    const session = await requireMember(request);
    const name = readMemberName(await readJson(request));

    const renamed = await getDb().transaction(async (transaction) => {
      const updated = await transaction
        .update(member)
        .set({ name })
        .where(eq(member.id, session.member.id))
        .returning({ id: member.id, name: member.name });

      if (updated.length === 0) {
        throw new HttpError(404, 'member_not_found');
      }

      // Bumping here, in the same transaction, lets every other phone see the new name through the next snapshot.
      await bumpVersion(transaction);
      return updated[0];
    });

    return json(200, { member: { id: renamed.id, name: renamed.name } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const session = await requireMember(request);

    await revokeMember(session.family.id, session.member.id);

    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
