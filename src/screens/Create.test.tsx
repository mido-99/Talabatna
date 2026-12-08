import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLocalData, getSetting } from '../db';
import { submitCreateFamily, submitCreatorJoin } from './Create';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('create Family submit', () => {
  beforeEach(async () => {
    await clearLocalData();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearLocalData();
  });

  it('saves the Family link after a successful create', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(201, { link: 'secret-1' })),
    );

    const link = await submitCreateFamily('setup-key');

    expect(link).toBe('secret-1');
    expect(await getSetting('familyLinkSecret')).toBe('secret-1');
  });

  it('does not save a link when create fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(409, { error: 'family_exists' })),
    );

    await expect(submitCreateFamily('setup-key')).rejects.toThrow();
    expect(await getSetting('familyLinkSecret')).toBeUndefined();
  });
});

describe('creator join submit', () => {
  beforeEach(async () => {
    await clearLocalData();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearLocalData();
  });

  it('saves the session and the same Family link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(201, { token: 'tok-1', member: { id: 'member-1', name: 'Mona' } }),
      ),
    );

    const session = await submitCreatorJoin('Mona', 'secret-1');

    expect(session).toEqual({ token: 'tok-1', memberId: 'member-1', memberName: 'Mona' });
    expect(await getSetting('token')).toBe('tok-1');
    expect(await getSetting('familyLinkSecret')).toBe('secret-1');
  });
});
