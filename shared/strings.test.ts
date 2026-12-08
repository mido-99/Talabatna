import { describe, expect, it } from 'vitest';
import { strings } from './strings';

describe('strings', () => {
  it('has no empty Arabic strings', () => {
    for (const value of Object.values(strings)) {
      expect(value.trim()).not.toBe('');
      expect(value).toMatch(/[\u0600-\u06ff]/);
    }
  });
});
