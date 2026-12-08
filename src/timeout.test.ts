import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { failureName, TimeoutError, withTimeout } from './timeout';

describe('withTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('passes the value through when the work settles in time', async () => {
    await expect(withTimeout(Promise.resolve(7), 1_000)).resolves.toBe(7);
  });

  it('rejects with a TimeoutError when the work never settles', async () => {
    const outcome = withTimeout(new Promise<never>(() => undefined), 1_000);
    const assertion = expect(outcome).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
  });

  it('names a failure without leaking its message', () => {
    expect(failureName(new TimeoutError())).toBe('TimeoutError');
    expect(failureName('x')).toBe('Error');
  });
});
