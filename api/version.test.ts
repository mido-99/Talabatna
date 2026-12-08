import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { opsVersion } from '../shared/ops';
import { jsonRequest, setupTestDatabase, type TestDatabase } from './_test-helpers';

const suite = describe.skipIf(!process.env.TEST_DATABASE_URL);
const setupKey = 'test-setup-key';

interface MemberSession {
  readonly token: string;
  readonly member: { readonly id: string; readonly name: string };
}

suite('/api/version', () => {
  let database!: TestDatabase;
  let create!: typeof import('./create').POST;
  let join!: typeof import('./join').POST;
  let link!: typeof import('./link').POST;
  let removeMember!: typeof import('./members').DELETE;
  let leave!: typeof import('./me').DELETE;
  let getVersion!: typeof import('./version').GET;

  async function createFamily(): Promise<string> {
    const response = await create(jsonRequest('/api/create', 'POST', { setupKey }));
    expect(response.status).toBe(201);
    return ((await response.json()) as { link: string }).link;
  }

  async function joinMember(link: string, name: string): Promise<MemberSession> {
    const response = await join(jsonRequest('/api/join', 'POST', { name, link }));
    expect(response.status).toBe(201);
    return (await response.json()) as MemberSession;
  }

  async function currentVersion(token: string): Promise<number> {
    const response = await getVersion(jsonRequest('/api/version', 'GET', undefined, token));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { version: number; apiVersion: number };
    expect(body.apiVersion).toBe(opsVersion);
    return body.version;
  }

  beforeAll(async () => {
    process.env.SETUP_KEY = setupKey;
    database = await setupTestDatabase();
    ({ POST: create } = await import('./create'));
    ({ POST: join } = await import('./join'));
    ({ POST: link } = await import('./link'));
    ({ DELETE: removeMember } = await import('./members'));
    ({ DELETE: leave } = await import('./me'));
    ({ GET: getVersion } = await import('./version'));
  }, 60_000);

  afterAll(async () => {
    await database.teardown();
  });

  beforeEach(async () => {
    await database.truncate();
  });

  it('member change bumps version', async () => {
    const familyLink = await createFamily();
    const first = await joinMember(familyLink, 'أحمد');
    const afterFirstJoin = await currentVersion(first.token);

    const second = await joinMember(familyLink, 'سارة');
    const afterSecondJoin = await currentVersion(first.token);
    expect(afterSecondJoin).toBe(afterFirstJoin + 1);

    const third = await joinMember(familyLink, 'ليلى');
    const afterThirdJoin = await currentVersion(first.token);
    expect(afterThirdJoin).toBe(afterSecondJoin + 1);

    const regenerated = await link(jsonRequest('/api/link', 'POST', undefined, first.token));
    expect(regenerated.status).toBe(200);
    const afterLink = await currentVersion(first.token);
    expect(afterLink).toBe(afterThirdJoin + 1);

    const left = await leave(jsonRequest('/api/me', 'DELETE', undefined, second.token));
    expect(left.status).toBe(204);
    const afterLeave = await currentVersion(first.token);
    expect(afterLeave).toBe(afterLink + 1);

    const removed = await removeMember(
      jsonRequest(`/api/members?id=${third.member.id}`, 'DELETE', undefined, first.token),
    );
    expect(removed.status).toBe(204);
    expect(await currentVersion(first.token)).toBe(afterLeave + 1);
  });
});
