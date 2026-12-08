import { and, eq, isNull } from 'drizzle-orm';
import { requireMember } from './_auth.js';
import { getDb } from './_db.js';
import { errorResponse, json, uuidParam } from './_http.js';
import { revokeMember } from './_membership.js';
import { member } from './_schema.js';

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireMember(request);

    const members = await getDb()
      .select({ id: member.id, name: member.name, joinedAt: member.createdAt })
      .from(member)
      .where(and(eq(member.familyId, session.family.id), isNull(member.revokedAt)))
      .orderBy(member.createdAt);

    return json(200, { members });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const session = await requireMember(request);
    const memberId = uuidParam(new URL(request.url).searchParams.get('id'));

    await revokeMember(session.family.id, memberId);

    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
