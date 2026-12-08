import { describe, expect, it } from 'vitest';
import { bearerToken } from './_auth';

function requestWithAuthorization(header?: string): Request {
  const headers = new Headers();
  if (header !== undefined) {
    headers.set('authorization', header);
  }
  return new Request('http://localhost/api/me', { headers });
}

describe('bearerToken', () => {
  it.each([
    ['Bearer abc123', 'abc123'],
    ['bearer abc123', 'abc123'],
    ['BEARER abc123', 'abc123'],
  ])('reads the token from %s', (header, expected) => {
    expect(bearerToken(requestWithAuthorization(header))).toBe(expected);
  });

  it.each([undefined, 'Basic abc123', 'Bearer', 'Bearer abc def'])(
    'rejects the malformed header %s',
    (header) => {
      expect(bearerToken(requestWithAuthorization(header))).toBeNull();
    },
  );
});
