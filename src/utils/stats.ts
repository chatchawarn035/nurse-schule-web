import { SHIFT_DEFINITIONS, type DaySchedule } from '../types/schedule';
import { formatYearMonthKey } from './temporal';

export interface MonthlyStats {
  nightCount: number;
  dayCount: number;
  eveningCount: number;
  otCount: number;
  offLeaveCount: number;
  totalShifts: number;
  regularHours: number;
  otHours: number;
  totalHours: number;
}

/**
 * Calculates shift counts, Off/Leave days, and regular/OT/total hour breakdowns
 * strictly for days whose `dateKey` starts with `YYYY-MM-` for the given (year, month).
 *
 * Each shift is 8 hours (`SHIFT_DEFINITIONS[id].durationHours`).
 * `offLeaveCount` counts every matching day with a non-null `leave`, even if the day
 * also contains shifts (e.g. an OT shift worked on a scheduled Day Off).
 */
export function calculateMonthlyStats(
  days: Record<string, DaySchedule>,
  year: number,
  month: number,
): MonthlyStats {
  const monthPrefix = `${formatYearMonthKey(year, month)}-`;

  let nightCount = 0;
  let dayCount = 0;
  let eveningCount = 0;
  let otCount = 0;
  let offLeaveCount = 0;
  let totalShifts = 0;
  let regularHours = 0;
  let otHours = 0;

  for (const day of Object.values(days)) {
    if (!day || typeof day.dateKey !== 'string' || !day.dateKey.startsWith(monthPrefix)) {
      continue;
    }

    if (day.leave != null) {
      offLeaveCount += 1;
    }

    if (!Array.isArray(day.shifts)) {
      continue;
    }

    for (const shift of day.shifts) {
      if (!shift) continue;
      const def = SHIFT_DEFINITIONS[shift.id];
      if (!def) continue;

      switch (shift.id) {
        case 'night':
          nightCount += 1;
          break;
        case 'day':
          dayCount += 1;
          break;
        case 'evening':
          eveningCount += 1;
          break;
      }

      totalShifts += 1;
      const hours = def.durationHours;
      if (shift.isOT) {
        otCount += 1;
        otHours += hours;
      } else {
        regularHours += hours;
      }
    }
  }

  return {
    nightCount,
    dayCount,
    eveningCount,
    otCount,
    offLeaveCount,
    totalShifts,
    regularHours,
    otHours,
    totalHours: regularHours + otHours,
  };
}
