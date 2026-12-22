import {
  DEFAULT_SYNC_SETTINGS,
  LEAVE_TYPES,
  SHIFT_ORDER,
  type DaySchedule,
  type Language,
  type LeaveType,
  type ScheduleStoreData,
  type ShiftAssignment,
  type ShiftId,
  type WeekStartsOn,
} from '../types/schedule';
import { getTodayDateKey, isValidDateKey } from './temporal';

export const MAX_BACKUP_BYTES = 1_048_576; // 1 MB

export interface PortableBackupSettings {
  language: Language;
  weekStartsOn: WeekStartsOn;
  dedicatedCalendarName: string;
  eventTagPrefix: string;
  syncLeaveEvents: boolean;
}

export interface PortableBackupData {
  version: 1;
  exportedAt: string;
  days: Record<string, DaySchedule>;
  settings: PortableBackupSettings;
}

export type BackupParseError = 'too_large' | 'invalid_json' | 'invalid_schema';

export type ParseBackupResult =
  | {
      ok: true;
      data: PortableBackupData;
      dayCount: number;
      shiftCount: number;
    }
  | {
      ok: false;
      error: BackupParseError;
    };

const UTF8_ENCODER = new TextEncoder();
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_SHIFT_IDS = new Set<string>(SHIFT_ORDER);
const VALID_LEAVE_TYPES = new Set<string>(LEAVE_TYPES);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasForbiddenOwnKey(obj: Record<string, unknown>): boolean {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return true;
    }
  }
  return false;
}

function isShiftId(value: unknown): value is ShiftId {
  return typeof value === 'string' && VALID_SHIFT_IDS.has(value);
}

function isLeaveType(value: unknown): value is LeaveType {
  return typeof value === 'string' && VALID_LEAVE_TYPES.has(value);
}

function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'th';
}

function isWeekStartsOn(value: unknown): value is WeekStartsOn {
  return value === 0 || value === 1;
}

function sanitizeShiftList(rawShifts: readonly ShiftAssignment[]): ShiftAssignment[] {
  const byId = new Map<ShiftId, ShiftAssignment>();
  for (const item of rawShifts) {
    if (!isShiftId(item.id)) continue;
    const prev = byId.get(item.id);
    byId.set(item.id, {
      id: item.id,
      isOT: prev ? prev.isOT || Boolean(item.isOT) : Boolean(item.isOT),
    });
  }
  const ordered: ShiftAssignment[] = [];
  for (const id of SHIFT_ORDER) {
    const found = byId.get(id);
    if (found) ordered.push(found);
  }
  return ordered;
}

/**
 * Builds a portable, account- and device-agnostic backup object from the store.
 * Strips device/account-local fields (`googleClientIdOverride`, `dedicatedCalendarId`,
 * `dedicatedCalendarAccount`, `lastSyncedAt`), prunes empty days, and canonically
 * deduplicates & sorts shifts.
 */
export function createPortableBackup(store: ScheduleStoreData): PortableBackupData {
  const exportedAt = new Date().toISOString();
  const cleanDays: Record<string, DaySchedule> = {};

  const sortedKeys = Object.keys(store.days)
    .filter((key) => !FORBIDDEN_KEYS.has(key) && isValidDateKey(key))
    .sort((a, b) => a.localeCompare(b));

  for (const dateKey of sortedKeys) {
    const day = store.days[dateKey];
    if (!day) continue;

    const shifts = sanitizeShiftList(Array.isArray(day.shifts) ? day.shifts : []);
    const leave = isLeaveType(day.leave) ? day.leave : undefined;
    const trimmedNote = typeof day.note === 'string' ? day.note.trim() : '';

    // Prune empty days
    if (shifts.length === 0 && !leave && trimmedNote.length === 0) {
      continue;
    }

    const cleanDay: DaySchedule = {
      dateKey,
      shifts,
      updatedAt:
        typeof day.updatedAt === 'string' && day.updatedAt.trim().length > 0
          ? day.updatedAt
          : exportedAt,
    };
    if (leave) {
      cleanDay.leave = leave;
    }
    if (trimmedNote.length > 0) {
      cleanDay.note = trimmedNote;
    }

    cleanDays[dateKey] = cleanDay;
  }

  const sync = store.settings?.sync ?? DEFAULT_SYNC_SETTINGS;

  return {
    version: 1,
    exportedAt,
    days: cleanDays,
    settings: {
      language: isLanguage(store.settings?.language) ? store.settings.language : 'en',
      weekStartsOn: isWeekStartsOn(store.settings?.weekStartsOn) ? store.settings.weekStartsOn : 0,
      dedicatedCalendarName:
        typeof sync.dedicatedCalendarName === 'string' && sync.dedicatedCalendarName.trim().length > 0
          ? sync.dedicatedCalendarName.trim()
          : DEFAULT_SYNC_SETTINGS.dedicatedCalendarName,
      eventTagPrefix:
        typeof sync.eventTagPrefix === 'string'
          ? sync.eventTagPrefix
          : DEFAULT_SYNC_SETTINGS.eventTagPrefix,
      syncLeaveEvents:
        typeof sync.syncLeaveEvents === 'boolean'
          ? sync.syncLeaveEvents
          : DEFAULT_SYNC_SETTINGS.syncLeaveEvents,
    },
  };
}

/**
 * Serializes a store snapshot into a formatted portable backup JSON string.
 */
export function serializeBackupJson(store: ScheduleStoreData): string {
  return JSON.stringify(createPortableBackup(store), null, 2);
}

/**
 * Triggers a browser download of the portable JSON backup file.
 */
export function downloadBackupJson(store: ScheduleStoreData, filename?: string): void {
  const json = serializeBackupJson(store);
  const safeFilename = filename?.trim() || `nurse-schedule-backup-${getTodayDateKey()}.json`;
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeFilename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/**
 * Strictly parses, validates, sanitizes, and prunes an imported JSON backup string.
 * Enforces the 1 MB UTF-8 byte ceiling, blocks prototype-pollution keys, validates
 * every dateKey/ShiftId/LeaveType, deduplicates & sorts shifts, and strips any
 * non-portable settings fields.
 */
export function parseAndValidateBackupJson(rawText: string): ParseBackupResult {
  if (typeof rawText !== 'string') {
    return { ok: false, error: 'invalid_schema' };
  }

  if (UTF8_ENCODER.encode(rawText).byteLength > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'too_large' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'invalid_json' };
  }

  if (!isPlainRecord(parsed) || hasForbiddenOwnKey(parsed)) {
    return { ok: false, error: 'invalid_schema' };
  }

  if (parsed.version !== 1) {
    return { ok: false, error: 'invalid_schema' };
  }

  if (!isPlainRecord(parsed.days) || hasForbiddenOwnKey(parsed.days)) {
    return { ok: false, error: 'invalid_schema' };
  }

  const exportedAt =
    typeof parsed.exportedAt === 'string' && parsed.exportedAt.trim().length > 0
      ? parsed.exportedAt
      : new Date().toISOString();

  // Validate optional portable settings
  const defaultSettings: PortableBackupSettings = {
    language: 'en',
    weekStartsOn: 0,
    dedicatedCalendarName: DEFAULT_SYNC_SETTINGS.dedicatedCalendarName,
    eventTagPrefix: DEFAULT_SYNC_SETTINGS.eventTagPrefix,
    syncLeaveEvents: DEFAULT_SYNC_SETTINGS.syncLeaveEvents,
  };

  let settings: PortableBackupSettings = { ...defaultSettings };

  if (parsed.settings !== undefined) {
    if (!isPlainRecord(parsed.settings) || hasForbiddenOwnKey(parsed.settings)) {
      return { ok: false, error: 'invalid_schema' };
    }

    const rawSettings = parsed.settings;

    if (rawSettings.language !== undefined && !isLanguage(rawSettings.language)) {
      return { ok: false, error: 'invalid_schema' };
    }
    if (rawSettings.weekStartsOn !== undefined && !isWeekStartsOn(rawSettings.weekStartsOn)) {
      return { ok: false, error: 'invalid_schema' };
    }
    if (
      rawSettings.dedicatedCalendarName !== undefined &&
      typeof rawSettings.dedicatedCalendarName !== 'string'
    ) {
      return { ok: false, error: 'invalid_schema' };
    }
    if (rawSettings.eventTagPrefix !== undefined && typeof rawSettings.eventTagPrefix !== 'string') {
      return { ok: false, error: 'invalid_schema' };
    }
    if (
      rawSettings.syncLeaveEvents !== undefined &&
      typeof rawSettings.syncLeaveEvents !== 'boolean'
    ) {
      return { ok: false, error: 'invalid_schema' };
    }

    settings = {
      language: isLanguage(rawSettings.language) ? rawSettings.language : defaultSettings.language,
      weekStartsOn: isWeekStartsOn(rawSettings.weekStartsOn)
        ? rawSettings.weekStartsOn
        : defaultSettings.weekStartsOn,
      dedicatedCalendarName:
        typeof rawSettings.dedicatedCalendarName === 'string' &&
        rawSettings.dedicatedCalendarName.trim().length > 0
          ? rawSettings.dedicatedCalendarName.trim()
          : defaultSettings.dedicatedCalendarName,
      eventTagPrefix:
        typeof rawSettings.eventTagPrefix === 'string'
          ? rawSettings.eventTagPrefix
          : defaultSettings.eventTagPrefix,
      syncLeaveEvents:
        typeof rawSettings.syncLeaveEvents === 'boolean'
          ? rawSettings.syncLeaveEvents
          : defaultSettings.syncLeaveEvents,
    };
  }

  // Validate and sanitize days
  const cleanDays: Record<string, DaySchedule> = {};
  let dayCount = 0;
  let shiftCount = 0;

  for (const [dateKey, rawDay] of Object.entries(parsed.days)) {
    if (FORBIDDEN_KEYS.has(dateKey) || !isValidDateKey(dateKey)) {
      return { ok: false, error: 'invalid_schema' };
    }

    if (!isPlainRecord(rawDay) || hasForbiddenOwnKey(rawDay)) {
      return { ok: false, error: 'invalid_schema' };
    }

    if (rawDay.dateKey !== undefined && rawDay.dateKey !== dateKey) {
      return { ok: false, error: 'invalid_schema' };
    }

    if (!Array.isArray(rawDay.shifts)) {
      return { ok: false, error: 'invalid_schema' };
    }

    const validatedShifts: ShiftAssignment[] = [];
    for (const rawShift of rawDay.shifts) {
      if (!isPlainRecord(rawShift) || hasForbiddenOwnKey(rawShift)) {
        return { ok: false, error: 'invalid_schema' };
      }
      if (!isShiftId(rawShift.id) || typeof rawShift.isOT !== 'boolean') {
        return { ok: false, error: 'invalid_schema' };
      }
      validatedShifts.push({ id: rawShift.id, isOT: rawShift.isOT });
    }

    const shifts = sanitizeShiftList(validatedShifts);

    let leave: LeaveType | undefined;
    if (rawDay.leave !== undefined && rawDay.leave !== null) {
      if (!isLeaveType(rawDay.leave)) {
        return { ok: false, error: 'invalid_schema' };
      }
      leave = rawDay.leave;
    }

    let trimmedNote = '';
    if (rawDay.note !== undefined && rawDay.note !== null) {
      if (typeof rawDay.note !== 'string') {
        return { ok: false, error: 'invalid_schema' };
      }
      trimmedNote = rawDay.note.trim();
    }

    if (rawDay.updatedAt !== undefined && typeof rawDay.updatedAt !== 'string') {
      return { ok: false, error: 'invalid_schema' };
    }

    // Prune empty days
    if (shifts.length === 0 && !leave && trimmedNote.length === 0) {
      continue;
    }

    const cleanDay: DaySchedule = {
      dateKey,
      shifts,
      updatedAt:
        typeof rawDay.updatedAt === 'string' && rawDay.updatedAt.trim().length > 0
          ? rawDay.updatedAt
          : exportedAt,
    };

    if (leave) {
      cleanDay.leave = leave;
    }
    if (trimmedNote.length > 0) {
      cleanDay.note = trimmedNote;
    }

    cleanDays[dateKey] = cleanDay;
    dayCount += 1;
    shiftCount += shifts.length;
  }

  return {
    ok: true,
    data: {
      version: 1,
      exportedAt,
      days: cleanDays,
      settings,
    },
    dayCount,
    shiftCount,
  };
}
