import { errorMessage, strings } from '../shared/strings';
import type { Session } from './db';

export const requestTimeout = 15_000;

export const maxMemberNameLength = 40;

export interface MemberSummary {
  readonly id: string;
  readonly name: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

interface JoinResponse {
  readonly token: string;
  readonly member: { readonly id: string; readonly name: string };
}

interface CreateResponse {
  readonly link: string;
}

export async function createFamily(setupKey: string): Promise<{ link: string }> {
  return postJson('/api/create', { setupKey }, readCreateResponse);
}

export async function joinFamily(name: string, link: string): Promise<Session> {
  const joined = await postJson('/api/join', { name, link }, readJoinResponse);
  return {
    token: joined.token,
    memberId: joined.member.id,
    memberName: joined.member.name,
  };
}

export async function renameMember(token: string, name: string): Promise<MemberSummary> {
  const response = await memberRequest(token, '/api/me', 'PATCH', { name });
  return readMember(await response.json());
}

export async function fetchMembers(token: string): Promise<MemberSummary[]> {
  const response = await memberRequest(token, '/api/members', 'GET', undefined);
  return readMembers(await response.json());
}

export async function removeMember(token: string, id: string): Promise<void> {
  await memberRequest(token, `/api/members?id=${encodeURIComponent(id)}`, 'DELETE', undefined);
}

export async function leaveFamily(token: string): Promise<void> {
  await memberRequest(token, '/api/me', 'DELETE', undefined);
}

export async function regenerateFamilyLink(token: string): Promise<string> {
  const response = await memberRequest(token, '/api/link', 'POST', undefined);
  return readLink(await response.json());
}

export function errorText(error: unknown): string {
  return error instanceof ApiError ? errorMessage(error.code) : strings.errorOffline;
}

async function memberRequest(
  token: string,
  path: string,
  method: string,
  body: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(requestTimeout),
  });

  if (!response.ok) {
    throw new ApiError(response.status, await readErrorCode(response));
  }
  return response;
}

async function postJson<T>(path: string, body: unknown, read: (value: unknown) => T): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(requestTimeout),
  });

  if (!response.ok) {
    throw new ApiError(response.status, await readErrorCode(response));
  }

  return read(await response.json());
}

async function readErrorCode(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === 'string') {
      return body.error;
    }
  } catch {
    // A non-JSON error body still leaves the status to fall back on.
  }
  return 'internal_error';
}

function readJoinResponse(raw: unknown): JoinResponse {
  if (
    isRecord(raw) &&
    typeof raw.token === 'string' &&
    isRecord(raw.member) &&
    typeof raw.member.id === 'string' &&
    typeof raw.member.name === 'string'
  ) {
    return { token: raw.token, member: { id: raw.member.id, name: raw.member.name } };
  }
  throw new ApiError(0, 'internal_error');
}

function readCreateResponse(raw: unknown): CreateResponse {
  if (isRecord(raw) && typeof raw.link === 'string') {
    return { link: raw.link };
  }
  throw new ApiError(0, 'internal_error');
}

function readMember(raw: unknown): MemberSummary {
  if (isRecord(raw) && isRecord(raw.member)) {
    return readMemberFields(raw.member);
  }
  throw new ApiError(0, 'internal_error');
}

function readMembers(raw: unknown): MemberSummary[] {
  if (isRecord(raw) && Array.isArray(raw.members)) {
    return raw.members.map(readMemberFields);
  }
  throw new ApiError(0, 'internal_error');
}

function readMemberFields(raw: unknown): MemberSummary {
  if (isRecord(raw) && typeof raw.id === 'string' && typeof raw.name === 'string') {
    return { id: raw.id, name: raw.name };
  }
  throw new ApiError(0, 'internal_error');
}

function readLink(raw: unknown): string {
  if (isRecord(raw) && typeof raw.link === 'string') {
    return raw.link;
  }
  throw new ApiError(0, 'internal_error');
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}
