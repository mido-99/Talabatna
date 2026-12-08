import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLocalData, getSetting } from '../db';
import { submitJoinFamily } from './Join';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('join Family submit', () => {
  beforeEach(async () => {
    await clearLocalData();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearLocalData();
  });

  it('saves the Family link after a successful join', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(201, { token: 'tok-1', member: { id: 'member-1', name: 'Mona' } }),
      ),
    );

    const session = await submitJoinFamily('Mona', 'secret-1');

    expect(session).toEqual({ token: 'tok-1', memberId: 'member-1', memberName: 'Mona' });
    expect(await getSetting('familyLinkSecret')).toBe('secret-1');
    expect(await getSetting('token')).toBe('tok-1');
  });

  it('does not save a link when join fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(400, { error: 'invalid_link' })),
    );

    await expect(submitJoinFamily('Mona', 'secret-1')).rejects.toThrow();
    expect(await getSetting('familyLinkSecret')).toBeUndefined();
    expect(await getSetting('token')).toBeUndefined();
  });
});
