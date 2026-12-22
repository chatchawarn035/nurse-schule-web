import { Temporal as PolyfillTemporal } from 'temporal-polyfill';
import { SHIFT_DEFINITIONS, type ShiftId, type WeekStartsOn } from '../types/schedule';

/**
 * Synchronous typed Temporal wrapper.
 * Uses native globalThis.Temporal when available, falling back seamlessly to temporal-polyfill.
 */
export const Temporal: typeof PolyfillTemporal =
  (globalThis as unknown as { Temporal?: typeof PolyfillTemporal }).Temporal ?? PolyfillTemporal;

export interface MonthGridDay {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
  dayOfWeek: number;
  inCurrentMonth: boolean;
}

export interface ShiftZonedRange {
  start: PolyfillTemporal.ZonedDateTime;
  end: PolyfillTemporal.ZonedDateTime;
  timeZone: string;
}

export interface MonthQueryBounds {
  timeMin: string;
  timeMax: string;
  monthPrefix: string;
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns the browser's active IANA time zone ID (e.g. "Asia/Bangkok").
 */
export function getLocalTimeZone(): string {
  try {
    return Temporal.Now.timeZoneId();
  } catch {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }
}

/**
 * Strictly validates an ISO PlainDate key ("YYYY-MM-DD").
 * Rejects malformed strings, impossible calendar dates (e.g. "2026-02-30"),
 * and prototype property names (e.g. "__proto__", "constructor").
 */
export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_PATTERN.test(value)) {
    return false;
  }
  try {
    const parsed = Temporal.PlainDate.from(value, { overflow: 'reject' });
    return parsed.toString() === value;
  } catch {
    return false;
  }
}

/**
 * Parses a validated "YYYY-MM-DD" dateKey into a Temporal.PlainDate.
 * Throws RangeError for invalid format or out-of-range calendar dates.
 */
export function parseDateKey(dateKey: string): PolyfillTemporal.PlainDate {
  if (!isValidDateKey(dateKey)) {
    throw new RangeError(`Invalid dateKey: "${String(dateKey)}"`);
  }
  return Temporal.PlainDate.from(dateKey, { overflow: 'reject' });
}

/**
 * Returns today's calendar date key ("YYYY-MM-DD") in the given or local IANA time zone.
 */
export function getTodayDateKey(timeZone: string = getLocalTimeZone()): string {
  return Temporal.Now.plainDateISO(timeZone).toString();
}

/**
 * Formats a (year, month) pair into canonical "YYYY-MM" string via Temporal.PlainYearMonth.
 */
export function formatYearMonthKey(year: number, month: number): string {
  const ym = Temporal.PlainYearMonth.from(
    { year, month, calendar: 'iso8601' },
    { overflow: 'reject' },
  );
  return ym.toString();
}

/**
 * Adds (or subtracts when negative) calendar days to a "YYYY-MM-DD" dateKey.
 */
export function addDays(dateKey: string, days: number): string {
  return parseDateKey(dateKey).add({ days }).toString();
}

/**
 * Builds the 7-column calendar grid cells (always 28, 35, or 42 cells) for the given month.
 * weekStartsOn: 0 = Sunday (default), 1 = Monday.
 */
export function getMonthGridDays(
  year: number,
  month: number,
  weekStartsOn: WeekStartsOn = 0,
): MonthGridDay[] {
  const ym = Temporal.PlainYearMonth.from(
    { year, month, calendar: 'iso8601' },
    { overflow: 'reject' },
  );
  const firstOfMonth = ym.toPlainDate({ day: 1 });
  // Temporal dayOfWeek: 1 = Monday .. 7 = Sunday -> convert to 0 = Sunday .. 6 = Saturday
  const firstDow = firstOfMonth.dayOfWeek % 7;
  const leadingDays = (firstDow - weekStartsOn + 7) % 7;
  const totalCells = Math.ceil((leadingDays + ym.daysInMonth) / 7) * 7;

  const gridStart = firstOfMonth.subtract({ days: leadingDays });
  const days: MonthGridDay[] = [];

  for (let i = 0; i < totalCells; i += 1) {
    const current = gridStart.add({ days: i });
    days.push({
      dateKey: current.toString(),
      year: current.year,
      month: current.month,
      day: current.day,
      dayOfWeek: current.dayOfWeek % 7,
      inCurrentMonth: current.year === year && current.month === month,
    });
  }

  return days;
}

/**
 * Computes the timezone-aware start and end ZonedDateTime for a shift on dateKey.
 * Evening shifts (16:00–00:00) cleanly roll over to 00:00 of the next calendar day.
 */
export function getShiftZonedRange(
  dateKey: string,
  shiftId: ShiftId,
  timeZone: string = getLocalTimeZone(),
): ShiftZonedRange {
  const plainDate = parseDateKey(dateKey);
  const def = SHIFT_DEFINITIONS[shiftId];

  const start = plainDate.toZonedDateTime({
    timeZone,
    plainTime: new Temporal.PlainTime(def.startHour, def.startMinute),
  });

  const endDate = def.rollsOverMidnight ? plainDate.add({ days: 1 }) : plainDate;
  const end = endDate.toZonedDateTime({
    timeZone,
    plainTime: new Temporal.PlainTime(def.endHour, def.endMinute),
  });

  return { start, end, timeZone };
}

/**
 * Serializes a ZonedDateTime to RFC 3339 with numeric offset ONLY (omitting RFC 9557
 * bracketed IANA zone suffix like "[Asia/Bangkok]" which Google Calendar API rejects with HTTP 400).
 */
export function toGoogleCalendarDateTime(zdt: PolyfillTemporal.ZonedDateTime): string {
  return zdt.toString({ timeZoneName: 'never' });
}

/**
 * Returns ±1 day buffered RFC 3339 query bounds for Google Calendar events.list,
 * plus the strict "YYYY-MM-" prefix used to filter returned events in memory.
 */
export function getMonthQueryBounds(
  year: number,
  month: number,
  timeZone: string = getLocalTimeZone(),
): MonthQueryBounds {
  const ym = Temporal.PlainYearMonth.from(
    { year, month, calendar: 'iso8601' },
    { overflow: 'reject' },
  );
  const firstDay = ym.toPlainDate({ day: 1 });
  const lastDay = ym.toPlainDate({ day: ym.daysInMonth });

  const startZdt = firstDay.subtract({ days: 1 }).toZonedDateTime({
    timeZone,
    plainTime: new Temporal.PlainTime(0, 0),
  });
  // Exclusive upper bound: lastDay + 2 days at 00:00 covers the full (lastDay + 1 day) buffer.
  const endZdt = lastDay.add({ days: 2 }).toZonedDateTime({
    timeZone,
    plainTime: new Temporal.PlainTime(0, 0),
  });

  return {
    timeMin: toGoogleCalendarDateTime(startZdt),
    timeMax: toGoogleCalendarDateTime(endZdt),
    monthPrefix: `${ym.toString()}-`,
  };
}
