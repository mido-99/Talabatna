import { describe, expect, it } from 'vitest';
import { HttpError } from './_http';
import { maxMemberNameLength, readMemberName } from './_name';

function errorCode(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof HttpError ? error.code : 'other';
  }
}

describe('member name', () => {
  it('trims and accepts a name up to the length limit', () => {
    expect(readMemberName({ name: '  أحمد  ' })).toBe('أحمد');
    expect(readMemberName({ name: 'ا'.repeat(maxMemberNameLength) })).toHaveLength(
      maxMemberNameLength,
    );
  });

  it('answers invalid_name for an empty or too long name', () => {
    expect(errorCode(() => readMemberName({ name: '   ' }))).toBe('invalid_name');
    expect(errorCode(() => readMemberName({ name: 'ا'.repeat(maxMemberNameLength + 1) }))).toBe(
      'invalid_name',
    );
  });
});
