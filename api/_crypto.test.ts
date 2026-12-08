import { describe, expect, it } from 'vitest';
import { generateSecret, hashSecret, secretsMatch } from './_crypto';

describe('secrets', () => {
  it('generates distinct URL-safe secrets', () => {
    const first = generateSecret();
    const second = generateSecret();

    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('hashes secrets deterministically to a hex digest', () => {
    const digest = hashSecret('device-token');

    expect(digest).toBe(hashSecret('device-token'));
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSecret('other-token')).not.toBe(digest);
  });

  it('matches only equal secrets', () => {
    expect(secretsMatch('setup-key', 'setup-key')).toBe(true);
    expect(secretsMatch('setup-key', 'setup-kez')).toBe(false);
    expect(secretsMatch('setup-key', 'setup-key ')).toBe(false);
    expect(secretsMatch('', '')).toBe(true);
    expect(secretsMatch('', 'setup-key')).toBe(false);
  });
});
