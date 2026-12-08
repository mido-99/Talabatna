import { eq } from 'drizzle-orm';
import { opsVersion } from '../shared/ops';
import { requireMember } from './_auth';
import { getDb } from './_db';
import { errorResponse, json } from './_http';
import { meta } from './_schema';

export async function GET(request: Request): Promise<Response> {
  try {
    await requireMember(request);

    const [row] = await getDb()
      .select({ version: meta.version })
      .from(meta)
      .where(eq(meta.id, 1))
      .limit(1);

    const response = json(200, { version: row?.version ?? 0, apiVersion: opsVersion });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
