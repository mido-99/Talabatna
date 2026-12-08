import { and, eq } from 'drizzle-orm';
import { generateSecret, hashSecret } from './_crypto';
import { getDb } from './_db';
import { errorResponse, HttpError, json, readJson, requiredString } from './_http';
import { family, familyLink, member } from './_schema';
import { bumpVersion } from './_version';

const maxNameLength = 40;

interface JoinInput {
  readonly name: string;
  readonly link: string;
}

function readJoinInput(body: Record<string, unknown>): JoinInput {
  const name = requiredString(body, 'name');
  if (name.length > maxNameLength) {
    throw new HttpError(400, 'invalid_name');
  }
  return { name, link: requiredString(body, 'link') };
}

async function joinFamily(
  input: JoinInput,
  token: string,
): Promise<{ id: string; name: string; familyId: number }> {
  return getDb().transaction(async (transaction) => {
    // Lock order is family then link everywhere (see link.ts), so a join
    // racing a regenerate cannot deadlock.
    await transaction.select({ id: family.id }).from(family).for('key share');

    const [activeLink] = await transaction
      .select({ familyId: familyLink.familyId })
      .from(familyLink)
      .where(and(eq(familyLink.secretHash, hashSecret(input.link)), eq(familyLink.active, true)))
      .for('update')
      .limit(1);

    if (activeLink === undefined) {
      throw new HttpError(401, 'invalid_link');
    }

    const [created] = await transaction
      .insert(member)
      .values({
        familyId: activeLink.familyId,
        name: input.name,
        tokenHash: hashSecret(token),
      })
      .returning({ id: member.id, name: member.name, familyId: member.familyId });

    await bumpVersion(transaction);
    return created;
  });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const input = readJoinInput(await readJson(request));
    const token = generateSecret();
    const joined = await joinFamily(input, token);

    return json(201, {
      token,
      member: { id: joined.id, name: joined.name },
      family: { id: joined.familyId },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
