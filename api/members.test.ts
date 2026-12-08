import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { jsonRequest, setupTestDatabase, testSchema, type TestDatabase } from './_test-helpers';

const suite = describe.skipIf(!process.env.TEST_DATABASE_URL);
const setupKey = 'test-setup-key';

interface CreateResponse {
  readonly link: string;
}

interface JoinResponse {
  readonly token: string;
  readonly member: { readonly id: string; readonly name: string };
}

interface MembersResponse {
  readonly members: { readonly id: string; readonly name: string }[];
}

suite('/api/members and /api/me', () => {
  let database!: TestDatabase;
  let create!: typeof import('./create').POST;
  let join!: typeof import('./join').POST;
  let listMembers!: typeof import('./members').GET;
  let removeMember!: typeof import('./members').DELETE;
  let leave!: typeof import('./me').DELETE;

  async function createFamily(): Promise<string> {
    const response = await create(jsonRequest('/api/create', 'POST', { setupKey }));
    const body = (await response.json()) as CreateResponse;
    return body.link;
  }

  async function joinMember(link: string, name: string): Promise<JoinResponse> {
    const response = await join(jsonRequest('/api/join', 'POST', { name, link }));
    expect(response.status).toBe(201);
    return (await response.json()) as JoinResponse;
  }

  beforeAll(async () => {
    process.env.SETUP_KEY = setupKey;
    database = await setupTestDatabase();
    ({ POST: create } = await import('./create'));
    ({ POST: join } = await import('./join'));
    ({ GET: listMembers, DELETE: removeMember } = await import('./members'));
    ({ DELETE: leave } = await import('./me'));
  }, 60_000);

  afterAll(async () => {
    await database.teardown();
  });

  beforeEach(async () => {
    await database.truncate();
  });

  it('cannot remove the last member', async () => {
    const link = await createFamily();
    const only = await joinMember(link, 'أحمد');

    const remove = await removeMember(
      jsonRequest(`/api/members?id=${only.member.id}`, 'DELETE', undefined, only.token),
    );
    expect(remove.status).toBe(409);
    expect(await remove.json()).toEqual({ error: 'last_member' });

    const leaving = await leave(jsonRequest('/api/me', 'DELETE', undefined, only.token));
    expect(leaving.status).toBe(409);
    expect(await leaving.json()).toEqual({ error: 'last_member' });

    const listed = await listMembers(jsonRequest('/api/members', 'GET', undefined, only.token));
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as MembersResponse;
    expect(body.members.map((member) => member.id)).toEqual([only.member.id]);
  });

  it('removed member gets 401 and loses subscriptions', async () => {
    const link = await createFamily();
    const first = await joinMember(link, 'أحمد');
    const second = await joinMember(link, 'سارة');

    await database.client.query(
      `insert into "${testSchema}".push_subscription (member_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)`,
      [second.member.id, 'https://push.example/first', 'p256dh-key', 'auth-key'],
    );

    const remove = await removeMember(
      jsonRequest(`/api/members?id=${second.member.id}`, 'DELETE', undefined, first.token),
    );
    expect(remove.status).toBe(204);

    const afterRemoval = await listMembers(
      jsonRequest('/api/members', 'GET', undefined, second.token),
    );
    expect(afterRemoval.status).toBe(401);

    const { rows } = await database.client.query<{ count: number }>(
      `select count(*)::int as count from "${testSchema}".push_subscription where member_id = $1`,
      [second.member.id],
    );
    expect(rows[0]?.count).toBe(0);

    const listed = await listMembers(jsonRequest('/api/members', 'GET', undefined, first.token));
    const body = (await listed.json()) as MembersResponse;
    expect(body.members.map((member) => member.id)).toEqual([first.member.id]);
  });
});
