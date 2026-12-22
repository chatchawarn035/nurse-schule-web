import { describe, expect, it } from 'vitest';
import type { DaySchedule } from '../../types/schedule';
import {
  detectInitialLanguage,
  formatFullDate,
  formatMonthYear,
  getTranslations,
  getWeekdayLabels,
} from '../../i18n/translations';
import { calculateMonthlyStats } from '../stats';

function makeDay(
  dateKey: string,
  shifts: DaySchedule['shifts'],
  leave: DaySchedule['leave'] = null,
  note?: string,
): DaySchedule {
  return {
    dateKey,
    shifts,
    leave,
    note,
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('calculateMonthlyStats', () => {
  it('returns all zeros for an empty schedule', () => {
    expect(calculateMonthlyStats({}, 2026, 12)).toEqual({
      nightCount: 0,
      dayCount: 0,
      eveningCount: 0,
      otCount: 0,
      offLeaveCount: 0,
      totalShifts: 0,
      regularHours: 0,
      otHours: 0,
      totalHours: 0,
    });
  });

  it('counts single, double, and triple shifts with regular vs OT hour breakdowns', () => {
    const days: Record<string, DaySchedule> = {
      '2026-12-01': makeDay('2026-12-01', [{ id: 'day', isOT: false }]),
      '2026-12-02': makeDay('2026-12-02', [
        { id: 'day', isOT: false },
        { id: 'evening', isOT: true },
      ]),
      '2026-12-03': makeDay('2026-12-03', [
        { id: 'night', isOT: false },
        { id: 'day', isOT: true },
        { id: 'evening', isOT: true },
      ]),
    };

    const stats = calculateMonthlyStats(days, 2026, 12);

    expect(stats).toEqual({
      nightCount: 1,
      dayCount: 3,
      eveningCount: 2,
      otCount: 3,
      offLeaveCount: 0,
      totalShifts: 6,
      regularHours: 24,
      otHours: 24,
      totalHours: 48,
    });
  });

  it('strictly scopes stats to YYYY-MM- and ignores neighboring months or other years', () => {
    const days: Record<string, DaySchedule> = {
      '2026-11-30': makeDay('2026-11-30', [{ id: 'evening', isOT: false }]),
      '2025-12-15': makeDay('2025-12-15', [{ id: 'night', isOT: true }], 'off'),
      '2026-12-15': makeDay('2026-12-15', [{ id: 'day', isOT: false }]),
      '2027-01-01': makeDay('2027-01-01', [{ id: 'night', isOT: false }]),
    };

    const dec2026 = calculateMonthlyStats(days, 2026, 12);
    expect(dec2026).toEqual({
      nightCount: 0,
      dayCount: 1,
      eveningCount: 0,
      otCount: 0,
      offLeaveCount: 0,
      totalShifts: 1,
      regularHours: 8,
      otHours: 0,
      totalHours: 8,
    });
  });

  it('zero-pads single-digit months accurately', () => {
    const days: Record<string, DaySchedule> = {
      '2026-02-05': makeDay('2026-02-05', [{ id: 'night', isOT: false }]),
      '2026-12-05': makeDay('2026-12-05', [{ id: 'day', isOT: false }]),
    };

    const feb = calculateMonthlyStats(days, 2026, 2);
    expect(feb.nightCount).toBe(1);
    expect(feb.dayCount).toBe(0);
    expect(feb.totalHours).toBe(8);
  });

  it('counts offLeaveCount for all leave types even when coexisting with an OT shift', () => {
    const days: Record<string, DaySchedule> = {
      '2026-12-04': makeDay('2026-12-04', [], 'off'),
      '2026-12-05': makeDay('2026-12-05', [{ id: 'day', isOT: true }], 'off', 'Called in for ward 4'),
      '2026-12-06': makeDay('2026-12-06', [], 'vacation'),
      '2026-12-07': makeDay('2026-12-07', [], 'sick'),
      '2026-12-08': makeDay('2026-12-08', [], 'personal'),
      '2026-12-09': makeDay('2026-12-09', [], null, 'Note only day'),
    };

    const stats = calculateMonthlyStats(days, 2026, 12);

    expect(stats).toEqual({
      nightCount: 0,
      dayCount: 1,
      eveningCount: 0,
      otCount: 1,
      offLeaveCount: 5,
      totalShifts: 1,
      regularHours: 0,
      otHours: 8,
      totalHours: 8,
    });
  });
});

describe('i18n translations and date formatters', () => {
  it('provides complete EN and TH dictionaries with compact codes and setup steps', () => {
    const en = getTranslations('en');
    const th = getTranslations('th');

    expect(en.shiftCodes).toEqual({ night: 'N', day: 'D', evening: 'E' });
    expect(th.shiftCodes).toEqual({ night: 'ด', day: 'ช', evening: 'บ' });

    expect(en.shiftLabels).toEqual({ night: 'Night', day: 'Day', evening: 'Evening' });
    expect(th.shiftLabels).toEqual({ night: 'ดึก', day: 'เช้า', evening: 'บ่าย' });

    expect(en.leaveLabels).toEqual({
      off: 'Off',
      vacation: 'Vacation',
      sick: 'Sick',
      personal: 'Personal',
    });
    expect(th.leaveLabels).toEqual({
      off: 'หยุด',
      vacation: 'พักร้อน',
      sick: 'ลาป่วย',
      personal: 'ลากิจ',
    });

    expect(en.sync.setupSteps.length).toBeGreaterThanOrEqual(3);
    expect(th.sync.setupSteps.length).toBeGreaterThanOrEqual(3);
    expect(en.sync.setupSteps.join(' ')).toContain('Test users');
    expect(th.sync.setupSteps.join(' ')).toContain('Test users');
  });

  it('formats month/year with Gregorian in EN and Buddhist Era in TH without UTC drift', () => {
    expect(formatMonthYear(2026, 12, 'en')).toBe('December 2026');
    expect(formatMonthYear(2026, 12, 'th')).toBe('ธันวาคม 2569');
    expect(formatMonthYear(2026, 1, 'en')).toBe('January 2026');
    expect(formatMonthYear(2026, 1, 'th')).toBe('มกราคม 2569');
  });

  it('formats full dates timezone-safely in EN and TH', () => {
    expect(formatFullDate('2026-12-15', 'en')).toBe('Tuesday, December 15, 2026');
    expect(formatFullDate('2026-12-15', 'th')).toBe('วันอังคารที่ 15 ธันวาคม 2569');
  });

  it('returns weekday labels ordered for Sunday-start (0) and Monday-start (1)', () => {
    const enSun = getWeekdayLabels('en', 0);
    const enMon = getWeekdayLabels('en', 1);
    const thSun = getWeekdayLabels('th', 0);
    const thMon = getWeekdayLabels('th', 1);

    expect(enSun).toHaveLength(7);
    expect(enSun[0]).toEqual({ short: 'Sun', long: 'Sunday' });
    expect(enSun[6]).toEqual({ short: 'Sat', long: 'Saturday' });

    expect(enMon[0]).toEqual({ short: 'Mon', long: 'Monday' });
    expect(enMon[6]).toEqual({ short: 'Sun', long: 'Sunday' });

    expect(thSun[0]).toEqual({ short: 'อา.', long: 'วันอาทิตย์' });
    expect(thMon[0]).toEqual({ short: 'จ.', long: 'วันจันทร์' });
    expect(thMon[6]).toEqual({ short: 'อา.', long: 'วันอาทิตย์' });
  });

  it('detects Thai vs English from navigator.language', () => {
    const originalLanguage = navigator.language;
    try {
      Object.defineProperty(navigator, 'language', { value: 'th-TH', configurable: true });
      expect(detectInitialLanguage()).toBe('th');

      Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true });
      expect(detectInitialLanguage()).toBe('en');
    } finally {
      Object.defineProperty(navigator, 'language', {
        value: originalLanguage,
        configurable: true,
      });
    }
  });
});
