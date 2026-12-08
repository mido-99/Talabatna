import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { jsonRequest, setupTestDatabase, type TestDatabase } from './_test-helpers';

const suite = describe.skipIf(!process.env.TEST_DATABASE_URL);
const setupKey = 'test-setup-key';

interface CreateResponse {
  readonly link: string;
}

interface JoinResponse {
  readonly token: string;
  readonly member: { readonly id: string; readonly name: string };
}

suite('POST /api/join', () => {
  let database!: TestDatabase;
  let create!: typeof import('./create').POST;
  let join!: typeof import('./join').POST;
  let regenerateLink!: typeof import('./link').POST;

  async function createFamily(): Promise<string> {
    const response = await create(jsonRequest('/api/create', 'POST', { setupKey }));
    const body = (await response.json()) as CreateResponse;
    return body.link;
  }

  async function joinWith(link: string, name: string): Promise<Response> {
    return join(jsonRequest('/api/join', 'POST', { name, link }));
  }

  beforeAll(async () => {
    process.env.SETUP_KEY = setupKey;
    database = await setupTestDatabase();
    ({ POST: create } = await import('./create'));
    ({ POST: join } = await import('./join'));
    ({ POST: regenerateLink } = await import('./link'));
  }, 60_000);

  afterAll(async () => {
    await database.teardown();
  });

  beforeEach(async () => {
    await database.truncate();
  });

  it('old link rejected after regenerate', async () => {
    const oldLink = await createFamily();
    const joined = (await (await joinWith(oldLink, 'أحمد')).json()) as JoinResponse;

    const regenerated = await regenerateLink(
      jsonRequest('/api/link', 'POST', undefined, joined.token),
    );
    expect(regenerated.status).toBe(200);
    const { link: newLink } = (await regenerated.json()) as CreateResponse;
    expect(newLink).not.toBe(oldLink);

    const withOldLink = await joinWith(oldLink, 'سارة');
    expect(withOldLink.status).toBe(401);
    expect(await withOldLink.json()).toEqual({ error: 'invalid_link' });

    expect((await joinWith(newLink, 'سارة')).status).toBe(201);
  });

  it('rejects an unknown link', async () => {
    await createFamily();

    const response = await joinWith('not-a-real-link', 'أحمد');

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'invalid_link' });
  });
});
