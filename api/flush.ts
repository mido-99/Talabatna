import { timingSafeEqual } from 'node:crypto';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import type { PushNotification } from '../shared/notifications.js';
import { getDb } from './_db.js';
import { errorResponse, json } from './_http.js';
import {
  buildAddNotification,
  buildTripNotification,
  defaultPushSender,
  type PushSender,
} from './_push.js';
import { member, pushBatch, pushSubscription } from './_schema.js';

const maxBatchesPerFlush = 20;
const maxFailures = 5;

interface ClaimedBatch {
  readonly id: string;
  readonly kind: string;
  readonly actorId: string;
  readonly payload: unknown;
}

interface Recipient {
  readonly subscriptionId: string;
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

interface DeliveryTally {
  sent: number;
  pruned: number;
  dropped: number;
  failures: number;
}

interface FlushCounts {
  /** Successful deliveries; `dropped` also counts a batch given up after 5 failures. */
  sent: number;
  pruned: number;
  retried: number;
  dropped: number;
}

function isAuthorized(request: Request): boolean {
  const expected = process.env.FLUSH_SECRET;
  if (expected === undefined || expected === '') {
    return false;
  }

  const provided = request.headers.get('x-flush-secret');
  if (provided === null) {
    return false;
  }

  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);
  return (
    expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes)
  );
}

/**
 * Claims due batches in one statement. A batch is due while unclaimed and
 * past due, or while claimed and older than a doubling backoff after a failed
 * attempt, or five minutes after a first claim that never finished (a crashed
 * flush; the window outlasts any normal delivery run). SKIP LOCKED lets
 * two concurrent calls skip the rows the other already claimed; a row that is
 * locked is re-checked against the predicate, so no batch is claimed twice.
 */
async function claimDueBatches(): Promise<ClaimedBatch[]> {
  const claimed = await getDb().execute<{
    id: string;
    kind: string;
    actor_id: string;
    payload: unknown;
  }>(sql`
    update ${pushBatch}
    set claimed_at = now()
    where id in (
      select id
      from ${pushBatch}
      where sent_at is null
        and fail_count < ${maxFailures}
        and (
          (claimed_at is null and due_at <= now())
          or (
            claimed_at is not null
            and claimed_at < now() - (
              case
                when fail_count = 0 then interval '5 minutes'
                else interval '1 minute' * power(2, fail_count)
              end
            )
          )
        )
      order by due_at
      for update skip locked
      limit ${maxBatchesPerFlush}
    )
    returning id, kind, actor_id, payload
  `);

  return claimed.rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    actorId: row.actor_id,
    payload: row.payload,
  }));
}

async function loadRecipients(
  batch: ClaimedBatch,
): Promise<{ actorName: string; recipients: Recipient[] }> {
  const [actor] = await getDb()
    .select({ name: member.name, familyId: member.familyId })
    .from(member)
    .where(eq(member.id, batch.actorId))
    .limit(1);

  if (actor === undefined) {
    return { actorName: '', recipients: [] };
  }

  const recipients = await getDb()
    .select({
      subscriptionId: pushSubscription.id,
      endpoint: pushSubscription.endpoint,
      p256dh: pushSubscription.p256dh,
      auth: pushSubscription.auth,
    })
    .from(pushSubscription)
    .innerJoin(member, eq(pushSubscription.memberId, member.id))
    .where(
      and(
        eq(member.familyId, actor.familyId),
        isNull(member.revokedAt),
        ne(member.id, batch.actorId),
      ),
    );

  return { actorName: actor.name, recipients };
}

function notificationFor(batch: ClaimedBatch, actorName: string): PushNotification | null {
  if (batch.kind === 'add') {
    const count = readNumber(batch.payload, 'count');
    return count === null ? null : buildAddNotification(actorName, count);
  }
  if (batch.kind === 'trip') {
    const bought = readNumber(batch.payload, 'bought');
    const total = readNumber(batch.payload, 'total');
    return bought === null || total === null
      ? null
      : buildTripNotification(actorName, bought, total);
  }
  return null;
}

function readNumber(payload: unknown, key: string): number | null {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

async function deliver(
  recipients: readonly Recipient[],
  notification: PushNotification,
  sender: PushSender,
): Promise<DeliveryTally> {
  const payload = JSON.stringify(notification);
  const tally: DeliveryTally = { sent: 0, pruned: 0, dropped: 0, failures: 0 };

  for (const recipient of recipients) {
    let status: number;
    try {
      ({ status } = await sender(
        { endpoint: recipient.endpoint, p256dh: recipient.p256dh, auth: recipient.auth },
        payload,
      ));
    } catch {
      // A transport failure is retriable like a 429/5xx response.
      tally.failures += 1;
      continue;
    }

    if (status >= 200 && status < 300) {
      tally.sent += 1;
    } else if (status === 404 || status === 410) {
      await deleteSubscription(recipient.subscriptionId);
      tally.pruned += 1;
    } else if (status === 429 || status >= 500) {
      tally.failures += 1;
    } else {
      // Other 4xx responses cannot succeed on retry: drop this delivery but
      // do not count it as a retriable failure.
      tally.dropped += 1;
    }
  }

  return tally;
}

async function deleteSubscription(subscriptionId: string): Promise<void> {
  await getDb().delete(pushSubscription).where(eq(pushSubscription.id, subscriptionId));
}

async function markSent(batchId: string): Promise<void> {
  await getDb()
    .update(pushBatch)
    .set({ sentAt: sql`now()` })
    .where(eq(pushBatch.id, batchId));
}

/**
 * A batch retries only when every retriable delivery failed and none
 * succeeded. A batch with no recipients, or with at least one success, is
 * closed so it is never sent again.
 */
async function finishBatch(
  batchId: string,
  tally: DeliveryTally,
): Promise<'sent' | 'retried' | 'dropped'> {
  if (tally.failures === 0 || tally.sent > 0) {
    await markSent(batchId);
    return 'sent';
  }

  const [row] = await getDb()
    .update(pushBatch)
    .set({ failCount: sql`${pushBatch.failCount} + 1` })
    .where(eq(pushBatch.id, batchId))
    .returning({ failCount: pushBatch.failCount });

  if (row !== undefined && row.failCount >= maxFailures) {
    await markSent(batchId);
    return 'dropped';
  }
  // claimed_at is intentionally kept: the batch retries after the doubling
  // delay, and the open-batch index lets new events start a separate batch.
  return 'retried';
}

export function createFlushHandler(sender: PushSender) {
  return async function flush(request: Request): Promise<Response> {
    if (!isAuthorized(request)) {
      return json(401, { error: 'unauthorized' });
    }

    try {
      const counts: FlushCounts = { sent: 0, pruned: 0, retried: 0, dropped: 0 };
      for (const batch of await claimDueBatches()) {
        const { actorName, recipients } = await loadRecipients(batch);
        const notification = notificationFor(batch, actorName);
        if (notification === null) {
          await markSent(batch.id);
          continue;
        }

        const tally = await deliver(recipients, notification, sender);
        const outcome = await finishBatch(batch.id, tally);
        counts.sent += tally.sent;
        counts.pruned += tally.pruned;
        counts.dropped += tally.dropped;
        if (outcome === 'retried') {
          counts.retried += 1;
        } else if (outcome === 'dropped') {
          counts.dropped += 1;
        }
      }
      return json(200, counts);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export const GET = createFlushHandler(defaultPushSender);
export const POST = createFlushHandler(defaultPushSender);
