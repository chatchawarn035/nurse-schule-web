export type ShiftId = 'night' | 'day' | 'evening';

export type LeaveType = 'off' | 'vacation' | 'sick' | 'personal';

export type Language = 'en' | 'th';

export type WeekStartsOn = 0 | 1;

export type ThemePreference = 'system' | 'light' | 'dark';

export type TargetCalendarMode = 'dedicated' | 'primary';

export type PaintTool = 'inspect' | 'night' | 'day' | 'evening' | 'off' | 'eraser';

export interface ShiftAssignment {
  id: ShiftId;
  isOT: boolean;
}

export interface DaySchedule {
  dateKey: string;
  shifts: ShiftAssignment[];
  leave?: LeaveType | null;
  note?: string;
  updatedAt: string;
}

export interface SyncSettings {
  googleClientIdOverride: string;
  targetCalendarMode: TargetCalendarMode;
  dedicatedCalendarId: string | null;
  dedicatedCalendarAccount: string | null;
  dedicatedCalendarName: string;
  eventTagPrefix: string;
  syncLeaveEvents: boolean;
  lastSyncedAt: string | null;
}

export interface ScheduleSettings {
  language: Language;
  weekStartsOn: WeekStartsOn;
  sync: SyncSettings;
}

export interface ScheduleStoreData {
  version: 1;
  days: Record<string, DaySchedule>;
  settings: ScheduleSettings;
}

export interface ShiftDefinition {
  id: ShiftId;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  durationHours: number;
  rollsOverMidnight: boolean;
  timeRangeLabel: string;
  codeEn: string;
  codeTh: string;
  googleColorId: string;
  googleOtColorId: string;
}

export interface GoogleUser {
  email: string;
  name?: string;
  picture?: string;
  sub?: string;
}

export interface SyncResult {
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  failed: number;
  calendarName: string;
  calendarId: string;
  errors?: string[];
}

export interface RestorePreview {
  yearMonth: string;
  calendarName: string;
  calendarId: string;
  dayCount: number;
  shiftCount: number;
  leaveCount: number;
  days: Record<string, DaySchedule>;
}

export const STORAGE_KEY = 'nurse_schedule_v1';

export const SHIFT_ORDER: readonly ShiftId[] = ['night', 'day', 'evening'] as const;

export const LEAVE_TYPES: readonly LeaveType[] = ['off', 'vacation', 'sick', 'personal'] as const;

export const LEAVE_GOOGLE_COLOR_ID = '8';

export const SHIFT_DEFINITIONS: Readonly<Record<ShiftId, ShiftDefinition>> = {
  night: {
    id: 'night',
    startHour: 0,
    startMinute: 0,
    endHour: 8,
    endMinute: 0,
    durationHours: 8,
    rollsOverMidnight: false,
    timeRangeLabel: '00:00–08:00',
    codeEn: 'N',
    codeTh: 'ด',
    googleColorId: '9', // Blueberry
    googleOtColorId: '11', // Tomato
  },
  day: {
    id: 'day',
    startHour: 8,
    startMinute: 0,
    endHour: 16,
    endMinute: 0,
    durationHours: 8,
    rollsOverMidnight: false,
    timeRangeLabel: '08:00–16:00',
    codeEn: 'D',
    codeTh: 'ช',
    googleColorId: '5', // Banana
    googleOtColorId: '11', // Tomato
  },
  evening: {
    id: 'evening',
    startHour: 16,
    startMinute: 0,
    endHour: 0,
    endMinute: 0,
    durationHours: 8,
    rollsOverMidnight: true,
    timeRangeLabel: '16:00–00:00',
    codeEn: 'E',
    codeTh: 'บ',
    googleColorId: '7', // Peacock
    googleOtColorId: '11', // Tomato
  },
} as const;

export const DEFAULT_SYNC_SETTINGS: Readonly<SyncSettings> = {
  googleClientIdOverride: '',
  targetCalendarMode: 'dedicated',
  dedicatedCalendarId: null,
  dedicatedCalendarAccount: null,
  dedicatedCalendarName: 'Nurse Schedule',
  eventTagPrefix: '[Nurse]',
  syncLeaveEvents: true,
  lastSyncedAt: null,
};

export function createDefaultStoreData(language: Language = 'en'): ScheduleStoreData {
  return {
    version: 1,
    days: {},
    settings: {
      language,
      weekStartsOn: 0,
      sync: { ...DEFAULT_SYNC_SETTINGS },
    },
  };
}
