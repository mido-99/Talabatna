import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { jsonRequest, setupTestDatabase, type TestDatabase } from './_test-helpers';

const suite = describe.skipIf(!process.env.TEST_DATABASE_URL);
const setupKey = 'test-setup-key';

suite('POST /api/create', () => {
  let database!: TestDatabase;
  let post!: typeof import('./create').POST;

  beforeAll(async () => {
    process.env.SETUP_KEY = setupKey;
    database = await setupTestDatabase();
    ({ POST: post } = await import('./create'));
  }, 60_000);

  afterAll(async () => {
    await database.teardown();
  });

  beforeEach(async () => {
    await database.truncate();
  });

  it('second create returns 409', async () => {
    const first = await post(jsonRequest('/api/create', 'POST', { setupKey }));
    const second = await post(jsonRequest('/api/create', 'POST', { setupKey }));

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ error: 'family_exists' });
  });

  it('succeeds once when two creates run concurrently', async () => {
    const responses = await Promise.all([
      post(jsonRequest('/api/create', 'POST', { setupKey })),
      post(jsonRequest('/api/create', 'POST', { setupKey })),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  });

  it('rejects a wrong setup key', async () => {
    const response = await post(jsonRequest('/api/create', 'POST', { setupKey: 'wrong-key' }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'invalid_setup_key' });
  });
});
