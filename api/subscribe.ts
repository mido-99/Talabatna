import { and, eq, sql } from 'drizzle-orm';
import { requireMember } from './_auth.js';
import { getDb } from './_db.js';
import { errorResponse, HttpError, json, readJson } from './_http.js';
import { pushSubscription } from './_schema.js';

const maxEndpointLength = 2048;
const maxKeyLength = 256;

interface ParsedSubscription {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

export async function GET(request: Request): Promise<Response> {
  try {
    await requireMember(request);
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    if (publicKey === undefined || publicKey === '') {
      throw new HttpError(500, 'internal_error');
    }
    return json(200, { publicKey });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireMember(request);
    const subscription = parseSubscription(await readJson(request));

    const [row] = await getDb()
      .insert(pushSubscription)
      .values({
        memberId: session.member.id,
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh,
        auth: subscription.auth,
      })
      .onConflictDoUpdate({
        target: pushSubscription.endpoint,
        // An endpoint belongs to the device that subscribed last, even if a
        // different Member signs in on that device.
        set: {
          memberId: session.member.id,
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      })
      // `xmax = 0` is true only for an inserted row, so an update answers 204.
      .returning({ inserted: sql<boolean>`xmax = 0` });

    return new Response(null, { status: row?.inserted === false ? 204 : 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const session = await requireMember(request);
    const body = await readJson(request);
    const endpoint = parseEndpoint(body.endpoint);

    await getDb()
      .delete(pushSubscription)
      .where(
        and(
          eq(pushSubscription.memberId, session.member.id),
          eq(pushSubscription.endpoint, endpoint),
        ),
      );

    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}

function parseSubscription(body: Record<string, unknown>): ParsedSubscription {
  const rawKeys = body.keys;
  const keys = rawKeys === undefined ? body : isRecord(rawKeys) ? rawKeys : null;
  if (keys === null) {
    throw new HttpError(400, 'invalid_body');
  }

  return {
    endpoint: parseEndpoint(body.endpoint),
    p256dh: parseKey(keys.p256dh),
    auth: parseKey(keys.auth),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseEndpoint(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxEndpointLength) {
    throw new HttpError(400, 'invalid_body');
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new HttpError(400, 'invalid_body');
  }
  if (parsed.protocol !== 'https:') {
    throw new HttpError(400, 'invalid_body');
  }
  return value;
}

function parseKey(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'invalid_body');
  }
  const key = value.trim();
  if (key === '' || key.length > maxKeyLength) {
    throw new HttpError(400, 'invalid_body');
  }
  return key;
}
