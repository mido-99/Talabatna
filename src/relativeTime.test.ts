import { describe, expect, it } from 'vitest';
import { formatAddedAt } from './relativeTime';

/** A fixed, machine-independent zone: the test never reads the host time zone. */
const zone = 'UTC';

function utc(year: number, month: number, day: number, hour = 12, minute = 0): number {
  return Date.UTC(year, month - 1, day, hour, minute);
}

interface Boundary {
  readonly label: string;
  readonly at: number;
  readonly now: number;
  readonly expected: string;
}

describe('relative added time', () => {
  it('formats each boundary', () => {
    const now = utc(2026, 1, 18, 17, 0);

    const cases: readonly Boundary[] = [
      { label: '0 s', at: now, now, expected: 'دلوقتي' },
      { label: '59 s', at: now - 59_000, now, expected: 'دلوقتي' },
      { label: '1 min', at: now - 60_000, now, expected: 'من دقيقة' },
      { label: '2 min', at: now - 2 * 60_000, now, expected: 'من دقيقتين' },
      { label: '3 min', at: now - 3 * 60_000, now, expected: 'من ٣ دقايق' },
      { label: '12 min', at: now - 12 * 60_000, now, expected: 'من ١٢ دقيقة' },
      { label: '59 min', at: now - 59 * 60_000, now, expected: 'من ٥٩ دقيقة' },
      {
        label: 'same day',
        at: utc(2026, 1, 18, 15, 20),
        now,
        expected: 'النهارده ٣:٢٠ م',
      },
      {
        label: 'midnight start of today',
        at: utc(2026, 1, 18, 0, 0),
        now: utc(2026, 1, 18, 3, 0),
        expected: 'النهارده ١٢:٠٠ ص',
      },
      {
        label: 'midnight with leading-zero minutes',
        at: utc(2026, 1, 18, 0, 5),
        now: utc(2026, 1, 18, 3, 0),
        expected: 'النهارده ١٢:٠٥ ص',
      },
      {
        label: '23:55 across the day change',
        at: utc(2026, 1, 17, 23, 55),
        now: utc(2026, 1, 18, 1, 0),
        expected: 'امبارح ١١:٥٥ م',
      },
      {
        label: '23:55 just after midnight stays minutes',
        at: utc(2026, 1, 17, 23, 55),
        now: utc(2026, 1, 18, 0, 5),
        expected: 'من ١٠ دقايق',
      },
      {
        label: 'leading-zero minutes after noon',
        at: utc(2026, 1, 18, 12, 5),
        now: utc(2026, 1, 18, 13, 5),
        expected: 'النهارده ١٢:٠٥ م',
      },
      {
        label: 'yesterday',
        at: utc(2026, 1, 17, 20, 30),
        now: utc(2026, 1, 18, 10, 0),
        expected: 'امبارح ٨:٣٠ م',
      },
      {
        label: 'midnight edge: under an hour wins over yesterday',
        at: utc(2026, 1, 17, 23, 30),
        now: utc(2026, 1, 18, 0, 10),
        expected: 'من ٤٠ دقيقة',
      },
      {
        label: 'midnight edge: yesterday after an hour',
        at: utc(2026, 1, 17, 22, 0),
        now: utc(2026, 1, 18, 1, 0),
        expected: 'امبارح ١٠:٠٠ م',
      },
      {
        label: '3 days',
        at: utc(2026, 1, 15, 12, 0),
        now: utc(2026, 1, 18, 12, 0),
        expected: 'الخميس',
      },
      {
        label: '7 days',
        at: utc(2025, 12, 12, 12, 0),
        now: utc(2025, 12, 19, 12, 0),
        expected: '١٢ ديسمبر',
      },
      {
        label: 'a year back',
        at: utc(2025, 12, 12, 12, 0),
        now: utc(2026, 12, 12, 12, 0),
        expected: '١٢ ديسمبر',
      },
    ];

    for (const { label, at, now: current, expected } of cases) {
      expect(formatAddedAt(at, current, zone), label).toBe(expected);
    }
  });
});
