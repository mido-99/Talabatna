import { describe, expect, it } from 'vitest';
import { HttpError, uuidParam } from './_http';

describe('uuidParam', () => {
  it('returns the canonical lowercase form of a valid id', () => {
    expect(uuidParam('2E77A1B0-0000-4000-8000-0123456789AB')).toBe(
      '2e77a1b0-0000-4000-8000-0123456789ab',
    );
  });

  it.each([null, '', 'not-a-uuid'])('rejects %s with a 400', (value) => {
    expect(() => uuidParam(value)).toThrow(HttpError);
  });
});
