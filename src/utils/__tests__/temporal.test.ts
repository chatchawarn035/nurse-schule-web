import { describe, it, expect } from 'vitest';
import {
  Temporal,
  addDays,
  formatYearMonthKey,
  getLocalTimeZone,
  getMonthGridDays,
  getMonthQueryBounds,
  getShiftZonedRange,
  getTodayDateKey,
  isValidDateKey,
  parseDateKey,
  toGoogleCalendarDateTime,
} from '../temporal';

describe('temporal date engine', () => {
  describe('isValidDateKey & parseDateKey', () => {
    it('accepts valid ISO PlainDate strings including leap day', () => {
      expect(isValidDateKey('2026-12-22')).toBe(true);
      expect(isValidDateKey('2024-02-29')).toBe(true);
      expect(isValidDateKey('2000-02-29')).toBe(true);
    });

    it('rejects malformed dates, impossible calendar dates, and prototype keys', () => {
      expect(isValidDateKey('2026-02-29')).toBe(false); // 2026 is not a leap year
      expect(isValidDateKey('2026-02-30')).toBe(false);
      expect(isValidDateKey('2026-04-31')).toBe(false);
      expect(isValidDateKey('2026-13-01')).toBe(false);
      expect(isValidDateKey('2026-1-5')).toBe(false);
      expect(isValidDateKey('2026-12-22T00:00:00Z')).toBe(false);
      expect(isValidDateKey('__proto__')).toBe(false);
      expect(isValidDateKey('constructor')).toBe(false);
      expect(isValidDateKey('prototype')).toBe(false);
      expect(isValidDateKey('')).toBe(false);
      expect(isValidDateKey(null)).toBe(false);
      expect(isValidDateKey(undefined)).toBe(false);
      expect(isValidDateKey(20261222)).toBe(false);
    });

    it('parses valid date keys and throws RangeError on invalid ones', () => {
      const pd = parseDateKey('2026-12-31');
      expect(pd.year).toBe(2026);
      expect(pd.month).toBe(12);
      expect(pd.day).toBe(31);
      expect(() => parseDateKey('2026-02-30')).toThrow(RangeError);
      expect(() => parseDateKey('__proto__')).toThrow(RangeError);
    });
  });

  describe('formatYearMonthKey, addDays, getTodayDateKey, getLocalTimeZone', () => {
    it('formats year and month with zero padding and rejects invalid months', () => {
      expect(formatYearMonthKey(2026, 1)).toBe('2026-01');
      expect(formatYearMonthKey(2026, 12)).toBe('2026-12');
      expect(() => formatYearMonthKey(2026, 13)).toThrow(RangeError);
    });

    it('adds and subtracts days across month, leap-year, and year boundaries', () => {
      expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
      expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
      expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
      expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
      expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    });

    it('returns a valid local time zone and today dateKey', () => {
      const tz = getLocalTimeZone();
      expect(typeof tz).toBe('string');
      expect(tz.length).toBeGreaterThan(0);

      const today = getTodayDateKey('Asia/Bangkok');
      expect(isValidDateKey(today)).toBe(true);
    });
  });

  describe('getMonthGridDays', () => {
    it('generates a 5-week (35-cell) Sunday-start grid for December 2026', () => {
      // Dec 1, 2026 is Tuesday (dow = 2); 2 leading + 31 days = 33 -> 35 cells
      const grid = getMonthGridDays(2026, 12, 0);
      expect(grid).toHaveLength(35);
      expect(grid[0]).toMatchObject({
        dateKey: '2026-11-29',
        dayOfWeek: 0,
        inCurrentMonth: false,
      });
      expect(grid[2]).toMatchObject({
        dateKey: '2026-12-01',
        dayOfWeek: 2,
        inCurrentMonth: true,
      });
      expect(grid[32]).toMatchObject({
        dateKey: '2026-12-31',
        dayOfWeek: 4,
        inCurrentMonth: true,
      });
      expect(grid[34]).toMatchObject({
        dateKey: '2027-01-02',
        dayOfWeek: 6,
        inCurrentMonth: false,
      });
    });

    it('generates a 6-week (42-cell) Sunday-start grid when month starts on Saturday with 31 days', () => {
      // Aug 2026 starts on Saturday (dow = 6): 6 leading + 31 days = 37 -> 42 cells
      const grid = getMonthGridDays(2026, 8, 0);
      expect(grid).toHaveLength(42);
      expect(grid[0].dateKey).toBe('2026-07-26');
      expect(grid[0].dayOfWeek).toBe(0);
      expect(grid[6].dateKey).toBe('2026-08-01');
      expect(grid[6].inCurrentMonth).toBe(true);
      expect(grid[36].dateKey).toBe('2026-08-31');
      expect(grid[41].dateKey).toBe('2026-09-05');
    });

    it('generates a 4-week (28-cell) Sunday-start grid for Feb 2026', () => {
      // Feb 1, 2026 is Sunday and 2026 is non-leap (28 days) -> exact 28 cells
      const grid = getMonthGridDays(2026, 2, 0);
      expect(grid).toHaveLength(28);
      expect(grid[0].dateKey).toBe('2026-02-01');
      expect(grid[27].dateKey).toBe('2026-02-28');
      expect(grid.every((d) => d.inCurrentMonth)).toBe(true);
    });

    it('handles leap year February 2024 with Monday start', () => {
      // Feb 1, 2024 is Thursday (dow = 4); Monday start -> 3 leading days (Jan 29, 30, 31)
      const grid = getMonthGridDays(2024, 2, 1);
      expect(grid).toHaveLength(35);
      expect(grid[0]).toMatchObject({
        dateKey: '2024-01-29',
        dayOfWeek: 1,
        inCurrentMonth: false,
      });
      expect(grid[3]).toMatchObject({
        dateKey: '2024-02-01',
        dayOfWeek: 4,
        inCurrentMonth: true,
      });
      expect(grid[31]).toMatchObject({
        dateKey: '2024-02-29',
        dayOfWeek: 4,
        inCurrentMonth: true,
      });
      expect(grid[34]).toMatchObject({
        dateKey: '2024-03-03',
        dayOfWeek: 0,
        inCurrentMonth: false,
      });
    });
  });

  describe('getShiftZonedRange & toGoogleCalendarDateTime', () => {
    it('builds Night (00:00-08:00) and Day (08:00-16:00) ranges on the same calendar day', () => {
      const night = getShiftZonedRange('2026-12-15', 'night', 'Asia/Bangkok');
      expect(toGoogleCalendarDateTime(night.start)).toBe('2026-12-15T00:00:00+07:00');
      expect(toGoogleCalendarDateTime(night.end)).toBe('2026-12-15T08:00:00+07:00');

      const day = getShiftZonedRange('2026-12-15', 'day', 'Asia/Bangkok');
      expect(toGoogleCalendarDateTime(day.start)).toBe('2026-12-15T08:00:00+07:00');
      expect(toGoogleCalendarDateTime(day.end)).toBe('2026-12-15T16:00:00+07:00');
    });

    it('rolls Evening shift (16:00-00:00) across midnight including Dec 31 -> Jan 1 year rollover', () => {
      const evening = getShiftZonedRange('2026-12-31', 'evening', 'Asia/Bangkok');
      expect(toGoogleCalendarDateTime(evening.start)).toBe('2026-12-31T16:00:00+07:00');
      expect(toGoogleCalendarDateTime(evening.end)).toBe('2027-01-01T00:00:00+07:00');
      expect(evening.end.toPlainDate().toString()).toBe('2027-01-01');
    });

    it('omits RFC 9557 bracketed IANA zone suffix from Google Calendar dateTime strings', () => {
      const zdt = Temporal.ZonedDateTime.from('2026-12-31T16:00:00+07:00[Asia/Bangkok]');
      const formatted = toGoogleCalendarDateTime(zdt);
      expect(formatted).toBe('2026-12-31T16:00:00+07:00');
      expect(formatted).not.toContain('[');
      expect(formatted).not.toContain(']');
    });

    it('handles DST transitions cleanly in America/New_York without shifting wall-clock times', () => {
      // 2026-03-08 is Spring Forward in America/New_York (02:00 jumps to 03:00; EST -05:00 -> EDT -04:00)
      const nightDst = getShiftZonedRange('2026-03-08', 'night', 'America/New_York');
      expect(toGoogleCalendarDateTime(nightDst.start)).toBe('2026-03-08T00:00:00-05:00');
      expect(toGoogleCalendarDateTime(nightDst.end)).toBe('2026-03-08T08:00:00-04:00');
    });
  });

  describe('getMonthQueryBounds', () => {
    it('returns ±1 day buffered bounds across year rollover with strict monthPrefix', () => {
      const bounds = getMonthQueryBounds(2026, 12, 'Asia/Bangkok');
      expect(bounds.monthPrefix).toBe('2026-12-');
      expect(bounds.timeMin).toBe('2026-11-30T00:00:00+07:00');
      // Covers all of 2027-01-01 (lastDay + 1d) via exclusive 2027-01-02T00:00:00
      expect(bounds.timeMax).toBe('2027-01-02T00:00:00+07:00');
      expect(bounds.timeMin).not.toContain('[');
      expect(bounds.timeMax).not.toContain('[');
    });

    it('handles January year-back buffer and leap February cleanly', () => {
      const janBounds = getMonthQueryBounds(2026, 1, 'UTC');
      expect(janBounds.monthPrefix).toBe('2026-01-');
      expect(janBounds.timeMin).toBe('2025-12-31T00:00:00+00:00');
      expect(janBounds.timeMax).toBe('2026-02-02T00:00:00+00:00');

      const leapFebBounds = getMonthQueryBounds(2024, 2, 'UTC');
      expect(leapFebBounds.monthPrefix).toBe('2024-02-');
      expect(leapFebBounds.timeMin).toBe('2024-01-31T00:00:00+00:00');
      expect(leapFebBounds.timeMax).toBe('2024-03-02T00:00:00+00:00');
    });
  });
});
