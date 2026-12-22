import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SYNC_SETTINGS,
  LEAVE_TYPES,
  SHIFT_ORDER,
  STORAGE_KEY,
  createDefaultStoreData,
  type DaySchedule,
  type Language,
  type LeaveType,
  type PaintTool,
  type ScheduleSettings,
  type ScheduleStoreData,
  type ShiftAssignment,
  type ShiftId,
  type SyncSettings,
  type WeekStartsOn,
} from '../types/schedule';
import { detectInitialLanguage } from '../i18n/translations';
import { formatYearMonthKey, isValidDateKey } from '../utils/temporal';

const SHIFT_ID_SET = new Set<string>(SHIFT_ORDER);
const LEAVE_TYPE_SET = new Set<string>(LEAVE_TYPES);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isShiftId(value: unknown): value is ShiftId {
  return typeof value === 'string' && SHIFT_ID_SET.has(value);
}

function isLeaveType(value: unknown): value is LeaveType {
  return typeof value === 'string' && LEAVE_TYPE_SET.has(value);
}

/**
 * Deduplicates shifts by `id` (last entry wins) and enforces canonical `SHIFT_ORDER`
 * (`night` -> `day` -> `evening`).
 */
export function normalizeShifts(rawShifts: unknown): ShiftAssignment[] {
  if (!Array.isArray(rawShifts)) {
    return [];
  }

  const byId = new Map<ShiftId, boolean>();
  for (const item of rawShifts) {
    if (!isPlainRecord(item) || !isShiftId(item.id)) {
      continue;
    }
    byId.set(item.id, Boolean(item.isOT));
  }

  const normalized: ShiftAssignment[] = [];
  for (const id of SHIFT_ORDER) {
    if (byId.has(id)) {
      normalized.push({ id, isOT: Boolean(byId.get(id)) });
    }
  }
  return normalized;
}

/**
 * Returns true if a day contains no shifts, no leave marker, and no non-whitespace note.
 */
export function isDayEmpty(day: Pick<DaySchedule, 'shifts' | 'leave' | 'note'>): boolean {
  return day.shifts.length === 0 && !day.leave && !day.note?.trim();
}

/**
 * Builds a clean, canonical `DaySchedule` or returns `null` if invalid or empty (pruned).
 */
export function sanitizeDaySchedule(dateKey: string, raw: unknown): DaySchedule | null {
  if (!isValidDateKey(dateKey) || !isPlainRecord(raw)) {
    return null;
  }

  const shifts = normalizeShifts(raw.shifts);
  const leave: LeaveType | null = isLeaveType(raw.leave) ? raw.leave : null;
  const rawNote = typeof raw.note === 'string' ? raw.note : undefined;

  if (shifts.length === 0 && !leave && !rawNote?.trim()) {
    return null;
  }

  const updatedAt =
    typeof raw.updatedAt === 'string' && raw.updatedAt.trim().length > 0
      ? raw.updatedAt
      : new Date().toISOString();

  const cleaned: DaySchedule = {
    dateKey,
    shifts,
    updatedAt,
  };

  if (leave !== null) {
    cleaned.leave = leave;
  }
  if (rawNote !== undefined && rawNote.length > 0) {
    cleaned.note = rawNote;
  }

  return cleaned;
}

/**
 * Sanitizes an arbitrary map of days: validates every `dateKey`, deduplicates/sorts shifts,
 * blocks prototype pollution, and prunes empty days.
 */
export function sanitizeDaysMap(rawDays: unknown): Record<string, DaySchedule> {
  const result: Record<string, DaySchedule> = {};
  if (!isPlainRecord(rawDays)) {
    return result;
  }

  for (const [key, value] of Object.entries(rawDays)) {
    const cleaned = sanitizeDaySchedule(key, value);
    if (cleaned) {
      result[key] = cleaned;
    }
  }

  return result;
}

function sanitizeSyncSettings(rawSync: unknown): SyncSettings {
  if (!isPlainRecord(rawSync)) {
    return { ...DEFAULT_SYNC_SETTINGS };
  }

  return {
    googleClientIdOverride:
      typeof rawSync.googleClientIdOverride === 'string'
        ? rawSync.googleClientIdOverride
        : DEFAULT_SYNC_SETTINGS.googleClientIdOverride,
    targetCalendarMode:
      rawSync.targetCalendarMode === 'primary' || rawSync.targetCalendarMode === 'dedicated'
        ? rawSync.targetCalendarMode
        : DEFAULT_SYNC_SETTINGS.targetCalendarMode,
    dedicatedCalendarId:
      typeof rawSync.dedicatedCalendarId === 'string' && rawSync.dedicatedCalendarId.length > 0
        ? rawSync.dedicatedCalendarId
        : null,
    dedicatedCalendarAccount:
      typeof rawSync.dedicatedCalendarAccount === 'string' &&
      rawSync.dedicatedCalendarAccount.length > 0
        ? rawSync.dedicatedCalendarAccount
        : null,
    dedicatedCalendarName:
      typeof rawSync.dedicatedCalendarName === 'string' &&
      rawSync.dedicatedCalendarName.trim().length > 0
        ? rawSync.dedicatedCalendarName
        : DEFAULT_SYNC_SETTINGS.dedicatedCalendarName,
    eventTagPrefix:
      typeof rawSync.eventTagPrefix === 'string'
        ? rawSync.eventTagPrefix
        : DEFAULT_SYNC_SETTINGS.eventTagPrefix,
    syncLeaveEvents:
      typeof rawSync.syncLeaveEvents === 'boolean'
        ? rawSync.syncLeaveEvents
        : DEFAULT_SYNC_SETTINGS.syncLeaveEvents,
    lastSyncedAt:
      typeof rawSync.lastSyncedAt === 'string' && rawSync.lastSyncedAt.length > 0
        ? rawSync.lastSyncedAt
        : null,
  };
}

export function sanitizeStoreData(
  raw: unknown,
  fallbackLanguage: Language = detectInitialLanguage(),
): ScheduleStoreData {
  if (!isPlainRecord(raw)) {
    return createDefaultStoreData(fallbackLanguage);
  }

  const rawSettings = isPlainRecord(raw.settings) ? raw.settings : {};
  const language: Language =
    rawSettings.language === 'en' || rawSettings.language === 'th'
      ? rawSettings.language
      : fallbackLanguage;
  const weekStartsOn: WeekStartsOn =
    rawSettings.weekStartsOn === 0 || rawSettings.weekStartsOn === 1
      ? rawSettings.weekStartsOn
      : 0;

  return {
    version: 1,
    days: sanitizeDaysMap(raw.days),
    settings: {
      language,
      weekStartsOn,
      sync: sanitizeSyncSettings(rawSettings.sync),
    },
  };
}

function mergeTwoDays(existing: DaySchedule, incoming: DaySchedule): DaySchedule {
  const mergedShifts = normalizeShifts([...existing.shifts, ...incoming.shifts]);
  const leave: LeaveType | null = incoming.leave ?? existing.leave ?? null;
  const note =
    incoming.note !== undefined && incoming.note.trim().length > 0
      ? incoming.note
      : existing.note;

  const merged: DaySchedule = {
    dateKey: incoming.dateKey,
    shifts: mergedShifts,
    updatedAt: incoming.updatedAt || new Date().toISOString(),
  };

  if (leave !== null) {
    merged.leave = leave;
  }
  if (note !== undefined && note.length > 0) {
    merged.note = note;
  }

  return merged;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (
    typeof err === 'object' &&
    err !== null &&
    'message' in err &&
    typeof (err as { message: unknown }).message === 'string' &&
    (err as { message: string }).message.length > 0
  ) {
    return (err as { message: string }).message;
  }
  return fallback;
}

function loadStoreFromStorage(): { data: ScheduleStoreData; error: string | null } {
  const fallbackLang = detectInitialLanguage();
  if (typeof window === 'undefined') {
    return { data: createDefaultStoreData(fallbackLang), error: null };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { data: createDefaultStoreData(fallbackLang), error: null };
    }
    const parsed: unknown = JSON.parse(raw);
    return { data: sanitizeStoreData(parsed, fallbackLang), error: null };
  } catch (err) {
    // Distinguish corrupt JSON (recoverable with default store, no storage write error)
    // vs SecurityError/storage access denial.
    if (err instanceof SyntaxError) {
      return { data: createDefaultStoreData(fallbackLang), error: null };
    }
    return {
      data: createDefaultStoreData(fallbackLang),
      error: getErrorMessage(err, 'Failed to access localStorage'),
    };
  }
}

function writeStoreToStorage(data: ScheduleStoreData): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return null;
  } catch (err) {
    return getErrorMessage(err, 'Failed to save to localStorage');
  }
}

export interface UseScheduleStoreResult {
  store: ScheduleStoreData;
  days: Record<string, DaySchedule>;
  settings: ScheduleSettings;
  storageError: string | null;
  canUndo: boolean;
  undoLastAction: () => boolean;
  toggleShift: (dateKey: string, shiftId: ShiftId, defaultOT?: boolean) => void;
  toggleShiftOT: (dateKey: string, shiftId: ShiftId) => void;
  setDayLeave: (dateKey: string, leave: LeaveType | null) => void;
  setDayNote: (dateKey: string, note: string) => void;
  clearDay: (dateKey: string) => void;
  applyPaintTool: (
    dateKey: string,
    tool: PaintTool,
    otModifier: boolean,
  ) => { changed: boolean; erased?: boolean };
  clearMonth: (year: number, month: number) => number;
  resetAllData: () => void;
  importDays: (incomingDays: Record<string, DaySchedule>, mode: 'merge' | 'replace') => number;
  restoreMonthDays: (
    year: number,
    month: number,
    incomingDays: Record<string, DaySchedule>,
    mode: 'merge' | 'replace',
  ) => number;
  updateSettings: (partial: Partial<Omit<ScheduleSettings, 'sync'>>) => void;
  updateSyncSettings: (partial: Partial<SyncSettings>) => void;
}

export function useScheduleStore(): UseScheduleStoreResult {
  const initialRef = useRef<{ data: ScheduleStoreData; error: string | null } | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadStoreFromStorage();
  }

  const [store, setStore] = useState<ScheduleStoreData>(initialRef.current.data);
  const [storageError, setStorageError] = useState<string | null>(initialRef.current.error);
  const [canUndo, setCanUndo] = useState<boolean>(false);

  const storeRef = useRef<ScheduleStoreData>(store);
  storeRef.current = store;

  const undoSnapshotRef = useRef<Record<string, DaySchedule> | null>(null);

  const commit = useCallback(
    (nextStore: ScheduleStoreData, snapshotForUndo?: Record<string, DaySchedule> | null) => {
      if (snapshotForUndo !== undefined) {
        undoSnapshotRef.current = snapshotForUndo;
        setCanUndo(snapshotForUndo !== null);
      }

      storeRef.current = nextStore;
      setStore(nextStore);

      const err = writeStoreToStorage(nextStore);
      setStorageError(err);
    },
    [],
  );

  // Cross-tab synchronization via window 'storage' event
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== null) {
        return;
      }

      undoSnapshotRef.current = null;
      setCanUndo(false);

      if (event.key === null || event.newValue === null) {
        const resetData = createDefaultStoreData(detectInitialLanguage());
        storeRef.current = resetData;
        setStore(resetData);
        setStorageError(null);
        return;
      }

      try {
        const parsed: unknown = JSON.parse(event.newValue);
        const nextData = sanitizeStoreData(parsed, storeRef.current.settings.language);
        storeRef.current = nextData;
        setStore(nextData);
        setStorageError(null);
      } catch {
        // Ignore corrupted cross-tab payload
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const undoLastAction = useCallback((): boolean => {
    const snapshot = undoSnapshotRef.current;
    if (snapshot === null) {
      return false;
    }

    const current = storeRef.current;
    const nextStore: ScheduleStoreData = {
      ...current,
      days: sanitizeDaysMap(snapshot),
    };
    commit(nextStore, null);
    return true;
  }, [commit]);

  const toggleShift = useCallback(
    (dateKey: string, shiftId: ShiftId, defaultOT: boolean = false): void => {
      if (!isValidDateKey(dateKey) || !isShiftId(shiftId)) {
        return;
      }

      const current = storeRef.current;
      const existing = current.days[dateKey];
      const existingShifts = existing?.shifts ?? [];
      const hasShift = existingShifts.some((s) => s.id === shiftId);

      const nextShifts = hasShift
        ? existingShifts.filter((s) => s.id !== shiftId)
        : normalizeShifts([...existingShifts, { id: shiftId, isOT: Boolean(defaultOT) }]);

      const nextDays = { ...current.days };
      const cleaned = sanitizeDaySchedule(dateKey, {
        dateKey,
        shifts: nextShifts,
        leave: existing?.leave ?? null,
        note: existing?.note,
        updatedAt: new Date().toISOString(),
      });

      if (cleaned) {
        nextDays[dateKey] = cleaned;
      } else {
        delete nextDays[dateKey];
      }

      commit({ ...current, days: nextDays });
    },
    [commit],
  );

  const toggleShiftOT = useCallback(
    (dateKey: string, shiftId: ShiftId): void => {
      if (!isValidDateKey(dateKey) || !isShiftId(shiftId)) {
        return;
      }

      const current = storeRef.current;
      const existing = current.days[dateKey];
      if (!existing) {
        return;
      }

      const index = existing.shifts.findIndex((s) => s.id === shiftId);
      if (index === -1) {
        return;
      }

      const nextShifts = normalizeShifts(
        existing.shifts.map((s) => (s.id === shiftId ? { ...s, isOT: !s.isOT } : s)),
      );

      const cleaned = sanitizeDaySchedule(dateKey, {
        ...existing,
        shifts: nextShifts,
        updatedAt: new Date().toISOString(),
      });

      if (!cleaned) {
        return;
      }

      commit({
        ...current,
        days: { ...current.days, [dateKey]: cleaned },
      });
    },
    [commit],
  );

  const setDayLeave = useCallback(
    (dateKey: string, leave: LeaveType | null): void => {
      if (!isValidDateKey(dateKey)) {
        return;
      }
      if (leave !== null && !isLeaveType(leave)) {
        return;
      }

      const current = storeRef.current;
      const existing = current.days[dateKey];
      const nextDays = { ...current.days };

      const cleaned = sanitizeDaySchedule(dateKey, {
        dateKey,
        shifts: existing?.shifts ?? [],
        leave,
        note: existing?.note,
        updatedAt: new Date().toISOString(),
      });

      if (cleaned) {
        nextDays[dateKey] = cleaned;
      } else {
        delete nextDays[dateKey];
      }

      commit({ ...current, days: nextDays });
    },
    [commit],
  );

  const setDayNote = useCallback(
    (dateKey: string, note: string): void => {
      if (!isValidDateKey(dateKey)) {
        return;
      }

      const current = storeRef.current;
      const existing = current.days[dateKey];
      const nextDays = { ...current.days };

      const cleaned = sanitizeDaySchedule(dateKey, {
        dateKey,
        shifts: existing?.shifts ?? [],
        leave: existing?.leave ?? null,
        note,
        updatedAt: new Date().toISOString(),
      });

      if (cleaned) {
        nextDays[dateKey] = cleaned;
      } else {
        delete nextDays[dateKey];
      }

      commit({ ...current, days: nextDays });
    },
    [commit],
  );

  const clearDay = useCallback(
    (dateKey: string): void => {
      if (!isValidDateKey(dateKey)) {
        return;
      }

      const current = storeRef.current;
      if (!current.days[dateKey]) {
        return;
      }

      const nextDays = { ...current.days };
      delete nextDays[dateKey];

      commit({ ...current, days: nextDays }, current.days);
    },
    [commit],
  );

  const applyPaintTool = useCallback(
    (
      dateKey: string,
      tool: PaintTool,
      otModifier: boolean,
    ): { changed: boolean; erased?: boolean } => {
      if (!isValidDateKey(dateKey) || tool === 'inspect') {
        return { changed: false };
      }

      const current = storeRef.current;
      const existing = current.days[dateKey];
      const now = new Date().toISOString();

      if (tool === 'night' || tool === 'day' || tool === 'evening') {
        const existingShifts = existing?.shifts ?? [];
        const match = existingShifts.find((s) => s.id === tool);

        let nextShifts: ShiftAssignment[];
        if (match && match.isOT === otModifier) {
          nextShifts = existingShifts.filter((s) => s.id !== tool);
        } else if (match) {
          nextShifts = normalizeShifts(
            existingShifts.map((s) => (s.id === tool ? { ...s, isOT: otModifier } : s)),
          );
        } else {
          nextShifts = normalizeShifts([...existingShifts, { id: tool, isOT: otModifier }]);
        }

        const nextDays = { ...current.days };
        const cleaned = sanitizeDaySchedule(dateKey, {
          dateKey,
          shifts: nextShifts,
          leave: existing?.leave ?? null,
          note: existing?.note,
          updatedAt: now,
        });

        if (cleaned) {
          nextDays[dateKey] = cleaned;
        } else {
          delete nextDays[dateKey];
        }

        commit({ ...current, days: nextDays });
        return { changed: true };
      }

      if (tool === 'off') {
        const nextLeave: LeaveType | null = existing?.leave === 'off' ? null : 'off';
        const nextDays = { ...current.days };
        const cleaned = sanitizeDaySchedule(dateKey, {
          dateKey,
          shifts: existing?.shifts ?? [],
          leave: nextLeave,
          note: existing?.note,
          updatedAt: now,
        });

        if (cleaned) {
          nextDays[dateKey] = cleaned;
        } else {
          delete nextDays[dateKey];
        }

        commit({ ...current, days: nextDays });
        return { changed: true };
      }

      if (tool === 'eraser') {
        if (!existing || (existing.shifts.length === 0 && !existing.leave)) {
          return { changed: false, erased: false };
        }

        const nextDays = { ...current.days };
        const cleaned = sanitizeDaySchedule(dateKey, {
          dateKey,
          shifts: [],
          leave: null,
          note: existing.note,
          updatedAt: now,
        });

        if (cleaned) {
          nextDays[dateKey] = cleaned;
        } else {
          delete nextDays[dateKey];
        }

        commit({ ...current, days: nextDays }, current.days);
        return { changed: true, erased: true };
      }

      return { changed: false };
    },
    [commit],
  );

  const clearMonth = useCallback(
    (year: number, month: number): number => {
      const monthPrefix = `${formatYearMonthKey(year, month)}-`;
      const current = storeRef.current;
      const nextDays: Record<string, DaySchedule> = {};
      let clearedCount = 0;

      for (const [key, day] of Object.entries(current.days)) {
        if (key.startsWith(monthPrefix)) {
          clearedCount += 1;
        } else {
          nextDays[key] = day;
        }
      }

      if (clearedCount === 0) {
        return 0;
      }

      commit({ ...current, days: nextDays }, current.days);
      return clearedCount;
    },
    [commit],
  );

  const resetAllData = useCallback((): void => {
    const current = storeRef.current;
    if (Object.keys(current.days).length === 0) {
      return;
    }

    commit({ ...current, days: {} }, current.days);
  }, [commit]);

  const importDays = useCallback(
    (incomingDays: Record<string, DaySchedule>, mode: 'merge' | 'replace'): number => {
      const sanitizedIncoming = sanitizeDaysMap(incomingDays);
      const importedCount = Object.keys(sanitizedIncoming).length;
      const current = storeRef.current;

      let nextDays: Record<string, DaySchedule>;
      if (mode === 'replace') {
        nextDays = sanitizedIncoming;
      } else {
        nextDays = { ...current.days };
        for (const [dateKey, incomingDay] of Object.entries(sanitizedIncoming)) {
          const existing = nextDays[dateKey];
          nextDays[dateKey] = existing ? mergeTwoDays(existing, incomingDay) : incomingDay;
        }
      }

      commit({ ...current, days: nextDays }, current.days);
      return importedCount;
    },
    [commit],
  );

  const restoreMonthDays = useCallback(
    (
      year: number,
      month: number,
      incomingDays: Record<string, DaySchedule>,
      mode: 'merge' | 'replace',
    ): number => {
      const monthPrefix = `${formatYearMonthKey(year, month)}-`;
      const sanitizedAll = sanitizeDaysMap(incomingDays);
      const scopedIncoming: Record<string, DaySchedule> = {};

      for (const [dateKey, day] of Object.entries(sanitizedAll)) {
        if (dateKey.startsWith(monthPrefix)) {
          scopedIncoming[dateKey] = day;
        }
      }

      const restoredCount = Object.keys(scopedIncoming).length;
      const current = storeRef.current;
      const nextDays: Record<string, DaySchedule> = {};

      if (mode === 'replace') {
        // Preserve every date outside the target month strictly untouched.
        for (const [dateKey, day] of Object.entries(current.days)) {
          if (!dateKey.startsWith(monthPrefix)) {
            nextDays[dateKey] = day;
          }
        }
        for (const [dateKey, day] of Object.entries(scopedIncoming)) {
          nextDays[dateKey] = day;
        }
      } else {
        Object.assign(nextDays, current.days);
        for (const [dateKey, incomingDay] of Object.entries(scopedIncoming)) {
          const existing = nextDays[dateKey];
          nextDays[dateKey] = existing ? mergeTwoDays(existing, incomingDay) : incomingDay;
        }
      }

      commit({ ...current, days: nextDays }, current.days);
      return restoredCount;
    },
    [commit],
  );

  const updateSettings = useCallback(
    (partial: Partial<Omit<ScheduleSettings, 'sync'>>): void => {
      const current = storeRef.current;
      const nextLanguage: Language =
        partial.language === 'en' || partial.language === 'th'
          ? partial.language
          : current.settings.language;
      const nextWeekStartsOn: WeekStartsOn =
        partial.weekStartsOn === 0 || partial.weekStartsOn === 1
          ? partial.weekStartsOn
          : current.settings.weekStartsOn;

      if (
        nextLanguage === current.settings.language &&
        nextWeekStartsOn === current.settings.weekStartsOn
      ) {
        return;
      }

      commit({
        ...current,
        settings: {
          ...current.settings,
          language: nextLanguage,
          weekStartsOn: nextWeekStartsOn,
        },
      });
    },
    [commit],
  );

  const updateSyncSettings = useCallback(
    (partial: Partial<SyncSettings>): void => {
      const current = storeRef.current;
      const nextSync = sanitizeSyncSettings({
        ...current.settings.sync,
        ...partial,
      });

      commit({
        ...current,
        settings: {
          ...current.settings,
          sync: nextSync,
        },
      });
    },
    [commit],
  );

  return {
    store,
    days: store.days,
    settings: store.settings,
    storageError,
    canUndo,
    undoLastAction,
    toggleShift,
    toggleShiftOT,
    setDayLeave,
    setDayNote,
    clearDay,
    applyPaintTool,
    clearMonth,
    resetAllData,
    importDays,
    restoreMonthDays,
    updateSettings,
    updateSyncSettings,
  };
}
