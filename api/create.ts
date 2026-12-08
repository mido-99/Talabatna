import { generateSecret, hashSecret, secretsMatch } from './_crypto.js';
import { getDb } from './_db.js';
import { errorResponse, HttpError, json, readJson, requiredString } from './_http.js';
import { family, familyLink, meta } from './_schema.js';

function assertSetupKey(candidate: string): void {
  const expected = process.env.SETUP_KEY;

  if (expected === undefined || expected === '') {
    throw new HttpError(500, 'setup_not_configured');
  }
  if (!secretsMatch(candidate, expected)) {
    throw new HttpError(401, 'invalid_setup_key');
  }
}

async function createFamilyWithLink(): Promise<string> {
  const link = generateSecret();

  await getDb().transaction(async (transaction) => {
    const inserted = await transaction
      .insert(family)
      .values({ id: 1 })
      .onConflictDoNothing()
      .returning({ id: family.id });

    if (inserted.length === 0) {
      throw new HttpError(409, 'family_exists');
    }

    await transaction.insert(meta).values({ id: 1 }).onConflictDoNothing();
    await transaction.insert(familyLink).values({ familyId: 1, secretHash: hashSecret(link) });
  });

  return link;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const setupKey = requiredString(await readJson(request), 'setupKey');
    assertSetupKey(setupKey);

    const link = await createFamilyWithLink();

    return json(201, { family: { id: 1 }, link });
  } catch (error) {
    return errorResponse(error);
  }
}
