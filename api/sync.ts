import type { OpStatus } from '../shared/ops.js';
import { opsVersion } from '../shared/ops.js';
import { applyOp, hasUnsupportedOpVersion, parseCartOp } from './_apply.js';
import { requireMember } from './_auth.js';
import { getDb } from './_db.js';
import { errorResponse, HttpError, json, readJson } from './_http.js';
import { readSnapshot } from './_snapshot.js';

interface OpAck {
  readonly op_id: string;
  readonly status: OpStatus;
}

function assertSupportedVersion(body: Record<string, unknown>): void {
  const version = body.v;
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    throw new HttpError(400, 'invalid_body');
  }
  if (version !== opsVersion) {
    throw new HttpError(426, 'update_required');
  }
}

function readOps(body: Record<string, unknown>): Record<string, unknown>[] {
  const ops = body.ops;
  if (!Array.isArray(ops)) {
    throw new HttpError(400, 'invalid_body');
  }

  return ops.map((op) => {
    if (
      op === null ||
      typeof op !== 'object' ||
      Array.isArray(op) ||
      typeof (op as Record<string, unknown>).op_id !== 'string' ||
      (op as Record<string, unknown>).op_id === ''
    ) {
      throw new HttpError(400, 'invalid_body');
    }
    return op as Record<string, unknown>;
  });
}

function readSince(body: Record<string, unknown>): number | null {
  const since = body.since;
  if (since === undefined) {
    return null;
  }
  if (typeof since !== 'number' || !Number.isInteger(since) || since < 0) {
    throw new HttpError(400, 'invalid_body');
  }
  return since;
}

const deterministicSqlState = /^2[23][0-9A-Z]{3}$/;

/**
 * A deterministic data (SQLSTATE class 22) or integrity (class 23) error means
 * the op itself is bad, so it can be acked `dropped`; its transaction already
 * rolled back and left no op_log row. Anything else (deadlock, connection
 * loss, unknown) is transient or environmental and must propagate so the phone
 * keeps its outbox and retries the batch.
 */
function isDeterministicDataError(error: unknown): boolean {
  return deterministicSqlState.test(sqlStateOf(error));
}

function sqlStateOf(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 5; depth += 1) {
    if (current === null || typeof current !== 'object') {
      return '';
    }
    const state = (current as { code?: unknown }).code;
    if (typeof state === 'string' && /^[0-9A-Z]{5}$/.test(state)) {
      return state;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return '';
}

async function applyBatch(
  memberId: string,
  ops: readonly Record<string, unknown>[],
): Promise<OpAck[]> {
  const acks: OpAck[] = [];

  for (const raw of ops) {
    const op = parseCartOp(raw, memberId);
    if (op === null) {
      acks.push({ op_id: raw.op_id as string, status: 'dropped' });
      continue;
    }

    // One transaction per op keeps server arrival order for last-write-wins
    // fields. A deterministic data or integrity error is confined to its own
    // op: the transaction rolls back (no op_log row), the op is acked
    // `dropped`, and the rest of the batch applies. Any other error propagates.
    try {
      const status = await getDb().transaction((transaction) => applyOp(transaction, memberId, op));
      acks.push({ op_id: op.op_id, status });
    } catch (error) {
      if (!isDeterministicDataError(error)) {
        throw error;
      }
      acks.push({ op_id: op.op_id, status: 'dropped' });
    }
  }

  return acks;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireMember(request);
    const body = await readJson(request);
    assertSupportedVersion(body);
    const ops = readOps(body);
    if (hasUnsupportedOpVersion(ops)) {
      throw new HttpError(426, 'update_required');
    }
    const since = readSince(body);

    const acks = await applyBatch(session.member.id, ops);
    const state = await readSnapshot();
    // A dropped op changes no server state, so the version can still equal
    // `since`. The snapshot goes back anyway: the phone wrote an optimistic
    // local row for that op, the ack removes it from the outbox, and no later
    // version change would ever replace the row with server state.
    const hasDroppedAck = acks.some((ack) => ack.status === 'dropped');
    const response = json(200, {
      apiVersion: opsVersion,
      version: state.version,
      ops: acks,
      snapshot: since === state.version && !hasDroppedAck ? null : state.snapshot,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
