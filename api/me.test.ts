import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { jsonRequest, setupTestDatabase, type TestDatabase } from './_test-helpers';

const suite = describe.skipIf(!process.env.TEST_DATABASE_URL);
const setupKey = 'test-setup-key';

interface MemberSession {
  readonly token: string;
  readonly member: { readonly id: string; readonly name: string };
}

interface MembersResponse {
  readonly members: { readonly id: string; readonly name: string }[];
}

suite('/api/me name', () => {
  let database!: TestDatabase;
  let create!: typeof import('./create').POST;
  let join!: typeof import('./join').POST;
  let rename!: typeof import('./me').PATCH;
  let listMembers!: typeof import('./members').GET;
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
    return ((await response.json()) as { version: number }).version;
  }

  beforeAll(async () => {
    process.env.SETUP_KEY = setupKey;
    database = await setupTestDatabase();
    ({ POST: create } = await import('./create'));
    ({ POST: join } = await import('./join'));
    ({ PATCH: rename } = await import('./me'));
    ({ GET: listMembers } = await import('./members'));
    ({ GET: getVersion } = await import('./version'));
  }, 60_000);

  afterAll(async () => {
    await database.teardown();
  });

  beforeEach(async () => {
    await database.truncate();
  });

  it('renames the member and bumps the version', async () => {
    const link = await createFamily();
    const member = await joinMember(link, 'أحمد');
    const before = await currentVersion(member.token);

    const response = await rename(
      jsonRequest('/api/me', 'PATCH', { name: '  أحمد علي  ' }, member.token),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      member: { id: member.member.id, name: 'أحمد علي' },
    });

    expect(await currentVersion(member.token)).toBe(before + 1);

    const listed = await listMembers(jsonRequest('/api/members', 'GET', undefined, member.token));
    const body = (await listed.json()) as MembersResponse;
    expect(body.members.map((row) => row.name)).toEqual(['أحمد علي']);
  });

  it('rejects an empty or too long name', async () => {
    const link = await createFamily();
    const member = await joinMember(link, 'أحمد');

    const empty = await rename(jsonRequest('/api/me', 'PATCH', { name: '   ' }, member.token));
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ error: 'invalid_name' });

    const tooLong = await rename(
      jsonRequest('/api/me', 'PATCH', { name: 'ا'.repeat(41) }, member.token),
    );
    expect(tooLong.status).toBe(400);
    expect(await tooLong.json()).toEqual({ error: 'invalid_name' });

    const anonymous = await rename(jsonRequest('/api/me', 'PATCH', { name: 'سارة' }));
    expect(anonymous.status).toBe(401);
  });
});
