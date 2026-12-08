import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const secretBytes = 32;

export function generateSecret(): string {
  return randomBytes(secretBytes).toString('base64url');
}

export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

/**
 * Compares two secrets through fixed-length SHA-256 digests so the comparison
 * neither leaks the expected length nor exits on the first differing byte.
 */
export function secretsMatch(candidate: string, expected: string): boolean {
  const candidateDigest = createHash('sha256').update(candidate, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(candidateDigest, expectedDigest);
}
