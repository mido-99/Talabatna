import { eq } from 'drizzle-orm';
import { getDb } from './_db.js';
import { hashSecret } from './_crypto.js';
import { HttpError } from './_http.js';
import { family, member } from './_schema.js';

interface Session {
  readonly member: {
    readonly id: string;
    readonly name: string;
  };
  readonly family: {
    readonly id: number;
  };
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (header === null) {
    return null;
  }

  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

async function authenticate(request: Request): Promise<Session | null> {
  const token = bearerToken(request);
  if (token === null) {
    return null;
  }

  const [row] = await getDb()
    .select({
      memberId: member.id,
      memberName: member.name,
      familyId: family.id,
      revokedAt: member.revokedAt,
    })
    .from(member)
    .innerJoin(family, eq(member.familyId, family.id))
    .where(eq(member.tokenHash, hashSecret(token)))
    .limit(1);

  if (row === undefined || row.revokedAt !== null) {
    return null;
  }

  return {
    member: { id: row.memberId, name: row.memberName },
    family: { id: row.familyId },
  };
}

export async function requireMember(request: Request): Promise<Session> {
  const session = await authenticate(request);
  if (session === null) {
    throw new HttpError(401, 'unauthorized');
  }
  return session;
}
