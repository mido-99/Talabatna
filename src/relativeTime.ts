import { strings } from '../shared/strings';
import { arabicCount } from './quantity';

export const minuteMs = 60_000;
const hourMs = 3_600_000;
const dayMs = 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

const weekdays = [
  strings.weekdaySunday,
  strings.weekdayMonday,
  strings.weekdayTuesday,
  strings.weekdayWednesday,
  strings.weekdayThursday,
  strings.weekdayFriday,
  strings.weekdaySaturday,
];

const months = [
  strings.monthJanuary,
  strings.monthFebruary,
  strings.monthMarch,
  strings.monthApril,
  strings.monthMay,
  strings.monthJune,
  strings.monthJuly,
  strings.monthAugust,
  strings.monthSeptember,
  strings.monthOctober,
  strings.monthNovember,
  strings.monthDecember,
];

interface LocalTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
}

/**
 * A Cart entry's server added time, in Egyptian Arabic.
 *
 * Minutes follow Egyptian usage: one is "من دقيقة", two is "من دقيقتين",
 * three to ten take the plural "دقايق", and eleven upwards take the singular
 * "دقيقة" again. The time zone is explicit so a caller (or a test) never
 * depends on the host's zone.
 */
export function formatAddedAt(at: number, now: number, timeZone?: string): string {
  const elapsed = now - at;
  if (elapsed < minuteMs) {
    return strings.relativeNow;
  }
  if (elapsed < hourMs) {
    return minutesAgo(Math.floor(elapsed / minuteMs));
  }

  const added = localTime(at, timeZone);
  const current = localTime(now, timeZone);
  const daysBack = dayNumber(current) - dayNumber(added);

  if (daysBack <= 0) {
    return strings.relativeToday.replace('{time}', clockTime(added));
  }
  if (daysBack === 1) {
    return strings.relativeYesterday.replace('{time}', clockTime(added));
  }
  if (daysBack <= 6) {
    return weekdays[weekdayOf(added)];
  }
  return `${arabicCount(added.day)} ${months[added.month - 1]}`;
}

function minutesAgo(minutes: number): string {
  if (minutes === 1) {
    return strings.relativeMinuteOne;
  }
  if (minutes === 2) {
    return strings.relativeMinuteTwo;
  }
  const template = minutes <= 10 ? strings.relativeMinuteFew : strings.relativeMinuteMany;
  return template.replace('{count}', arabicCount(minutes));
}

function clockTime(time: LocalTime): string {
  const hour = time.hour % 12 === 0 ? 12 : time.hour % 12;
  const minute = arabicCount(time.minute).padStart(2, strings.arabicDigits[0]);
  const suffix = time.hour < 12 ? strings.relativeMorning : strings.relativeEvening;
  return `${arabicCount(hour)}:${minute} ${suffix}`;
}

function localTime(instant: number, timeZone: string | undefined): LocalTime {
  const formatter = formatterFor(timeZone);
  const parts = formatter
    .formatToParts(new Date(instant))
    .filter((part) => part.type !== 'literal');

  const value = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((candidate) => candidate.type === type);
    return part === undefined ? Number.NaN : Number(part.value);
  };

  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
  };
}

/** One formatter per zone; `''` is the device's own zone. */
function formatterFor(timeZone: string | undefined): Intl.DateTimeFormat {
  const key = timeZone ?? '';
  const cached = formatters.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  formatters.set(key, formatter);
  return formatter;
}

function dayNumber(time: LocalTime): number {
  return Math.floor(Date.UTC(time.year, time.month - 1, time.day) / dayMs);
}

function weekdayOf(time: LocalTime): number {
  return new Date(Date.UTC(time.year, time.month - 1, time.day)).getUTCDay();
}
