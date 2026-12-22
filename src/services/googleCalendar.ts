import {
  LEAVE_GOOGLE_COLOR_ID,
  LEAVE_TYPES,
  SHIFT_DEFINITIONS,
  SHIFT_ORDER,
  type DaySchedule,
  type Language,
  type LeaveType,
  type RestorePreview,
  type ShiftAssignment,
  type ShiftId,
  type SyncResult,
  type SyncSettings,
} from '../types/schedule';
import {
  Temporal,
  addDays,
  formatYearMonthKey,
  getLocalTimeZone,
  getMonthQueryBounds,
  getShiftZonedRange,
  isValidDateKey,
  toGoogleCalendarDateTime,
} from '../utils/temporal';

export const APP_PROPERTY_KEY = 'app';
export const APP_PROPERTY_VALUE = 'nurse-schedule-planner';
export const CALENDAR_DESCRIPTION_MARKER = '[nurse-schedule-planner]';
export const GOOGLE_CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

const EVENT_DESCRIPTION_FOOTER = 'Managed by Nurse Schedule Planner';
const DEFAULT_CALENDAR_NAME = 'Nurse Schedule';
const DEFAULT_MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 300;
const MAX_RETRY_DELAY_MS = 10_000;
const MAX_PAGES = 50;
const WRITE_CONCURRENCY = 3;

const SHIFT_LABELS: Readonly<Record<Language, Readonly<Record<ShiftId, string>>>> = {
  en: {
    night: 'Night',
    day: 'Day',
    evening: 'Evening',
  },
  th: {
    night: 'เวรดึก',
    day: 'เวรเช้า',
    evening: 'เวรบ่าย',
  },
};

const LEAVE_LABELS: Readonly<Record<Language, Readonly<Record<LeaveType, string>>>> = {
  en: {
    off: 'Day Off',
    vacation: 'Vacation',
    sick: 'Sick Leave',
    personal: 'Personal Leave',
  },
  th: {
    off: 'วันหยุด',
    vacation: 'ลาพักร้อน',
    sick: 'ลาป่วย',
    personal: 'ลากิจ',
  },
};

type RemoteShiftKey = ShiftId | 'leave';

export class GoogleCalendarApiError extends Error {
  readonly status: number;
  readonly reason?: string;
  readonly body?: string;

  constructor(status: number, message: string, reason?: string, body?: string) {
    super(message);
    this.name = 'GoogleCalendarApiError';
    this.status = status;
    this.reason = reason;
    this.body = body;
  }
}

export interface CalendarFetchOptions {
  accessToken: string;
  path: string;
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  maxRetries?: number;
}

export interface EnsureDedicatedCalendarOptions {
  accessToken: string;
  calendarName: string;
  savedCalendarId?: string | null;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
}

export interface EnsureDedicatedCalendarResult {
  calendarId: string;
  calendarName: string;
  created: boolean;
}

export interface SyncMonthOptions {
  accessToken: string;
  calendarId: string;
  calendarName: string;
  year: number;
  month: number;
  days: Record<string, DaySchedule>;
  syncSettings: SyncSettings;
  lang: Language;
  timeZone?: string;
  onProgress?: (done: number, total: number) => void;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
}

export interface FetchMonthRestorePreviewOptions {
  accessToken: string;
  calendarId: string;
  calendarName: string;
  year: number;
  month: number;
  timeZone?: string;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
}

interface GoogleCalendarListEntry {
  id: string;
  summary?: string;
  description?: string;
  accessRole?: 'freeBusyReader' | 'reader' | 'writer' | 'owner' | string;
  primary?: boolean;
  deleted?: boolean;
}

interface GoogleCalendarListResponse {
  items?: GoogleCalendarListEntry[];
  nextPageToken?: string;
}

interface GoogleEventDateTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

interface AppEventPrivateProperties {
  app: string;
  version: string;
  dateKey: string;
  shiftId: RemoteShiftKey;
  isOT: string;
  leave: string;
}

interface GoogleCalendarEvent {
  id?: string;
  status?: string;
  updated?: string;
  summary?: string;
  description?: string;
  colorId?: string;
  start?: GoogleEventDateTime;
  end?: GoogleEventDateTime;
  extendedProperties?: {
    private?: Record<string, string | undefined>;
    shared?: Record<string, string | undefined>;
  };
}

interface GoogleEventsListResponse {
  items?: GoogleCalendarEvent[];
  nextPageToken?: string;
}

interface DesiredCalendarEvent {
  summary: string;
  description: string;
  colorId: string;
  start: GoogleEventDateTime;
  end: GoogleEventDateTime;
  extendedProperties: {
    private: AppEventPrivateProperties;
  };
}

interface FilteredRemoteEvent {
  event: GoogleCalendarEvent & { id: string };
  dateKey: string;
  shiftId: RemoteShiftKey;
  compositeKey: string;
  priv: Record<string, string | undefined>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

function parseGoogleErrorPayload(rawBody: string): { message?: string; reason?: string } {
  if (!rawBody) return {};
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    };
    const message = parsed.error?.message ?? parsed.error?.errors?.[0]?.message;
    const reason = parsed.error?.errors?.[0]?.reason;
    return { message, reason };
  } catch {
    return {};
  }
}

function isRetryableResponse(status: number, reason?: string, message?: string): boolean {
  if (status === 429) return true;
  if (status >= 500 && status < 600) return true;
  if (status === 403) {
    const combined = `${reason ?? ''} ${message ?? ''}`.toLowerCase();
    return (
      combined.includes('ratelimitexceeded') ||
      combined.includes('userratelimitexceeded')
    );
  }
  return false;
}

function computeRetryDelayMs(attempt: number, retryAfterHeader: string | null): number {
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader.trim());
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, Math.round(seconds * 1000)));
    }
  }
  return Math.min(MAX_RETRY_DELAY_MS, BASE_RETRY_DELAY_MS * 2 ** attempt);
}

/**
 * Performs an authenticated Google Calendar API v3 request with bounded exponential backoff
 * on HTTP 429, 403 rateLimitExceeded/userRateLimitExceeded, and 5xx responses.
 */
export async function calendarFetch<T = unknown>(options: CalendarFetchOptions): Promise<T> {
  const {
    accessToken,
    path,
    method = 'GET',
    query,
    body,
    fetchFn = globalThis.fetch,
    sleepFn = defaultSleep,
    maxRetries = DEFAULT_MAX_RETRIES,
  } = options;

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${GOOGLE_CALENDAR_API_BASE}${normalizedPath}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
  };
  let serializedBody: string | undefined;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    serializedBody = JSON.stringify(body);
  }

  let attempt = 0;
  while (true) {
    const response = await fetchFn(url.toString(), {
      method,
      headers,
      ...(serializedBody !== undefined ? { body: serializedBody } : {}),
    });

    if (response.ok) {
      if (response.status === 204) {
        return undefined as T;
      }
      const text = await response.text();
      if (!text) {
        return undefined as T;
      }
      return JSON.parse(text) as T;
    }

    const rawBody = await response.text().catch(() => '');
    const { message, reason } = parseGoogleErrorPayload(rawBody);
    const errorMessage =
      message || `Google Calendar API request failed (HTTP ${response.status}).`;

    if (attempt < maxRetries && isRetryableResponse(response.status, reason, message)) {
      const delayMs = computeRetryDelayMs(attempt, response.headers?.get?.('Retry-After') ?? null);
      attempt += 1;
      await sleepFn(delayMs);
      continue;
    }

    throw new GoogleCalendarApiError(response.status, errorMessage, reason, rawBody);
  }
}

function isWritableCalendarRole(role: string | undefined): boolean {
  return role === 'owner' || role === 'writer';
}

/**
 * Ensures the dedicated secondary "Nurse Schedule" calendar exists and is writable.
 * Verifies a cached calendar ID first (recovering cleanly from 404/410/403), then paginates
 * calendarList preferring calendars with the [nurse-schedule-planner] marker and owner/writer role,
 * and finally creates a new dedicated calendar if none is found.
 */
export async function ensureDedicatedCalendar(
  options: EnsureDedicatedCalendarOptions,
): Promise<EnsureDedicatedCalendarResult> {
  const { accessToken, savedCalendarId, fetchFn, sleepFn } = options;
  const targetName = options.calendarName.trim() || DEFAULT_CALENDAR_NAME;

  const trimmedSavedId = savedCalendarId?.trim();
  if (trimmedSavedId) {
    try {
      const existing = await calendarFetch<GoogleCalendarListEntry>({
        accessToken,
        path: `/users/me/calendarList/${encodeURIComponent(trimmedSavedId)}`,
        method: 'GET',
        fetchFn,
        sleepFn,
      });

      if (existing && existing.id && !existing.deleted && isWritableCalendarRole(existing.accessRole)) {
        return {
          calendarId: existing.id,
          calendarName: existing.summary || targetName,
          created: false,
        };
      }
    } catch (err) {
      if (
        err instanceof GoogleCalendarApiError &&
        (err.status === 404 || err.status === 410 || err.status === 403)
      ) {
        // Stale, deleted, or inaccessible saved calendar ID — fall through to scan/recreate.
      } else {
        throw err;
      }
    }
  }

  let markedMatch: GoogleCalendarListEntry | null = null;
  let ownedNameMatch: GoogleCalendarListEntry | null = null;

  let pageToken: string | undefined;
  const seenTokens = new Set<string>();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await calendarFetch<GoogleCalendarListResponse>({
      accessToken,
      path: '/users/me/calendarList',
      method: 'GET',
      query: {
        maxResults: 250,
        pageToken,
      },
      fetchFn,
      sleepFn,
    });

    for (const entry of response.items ?? []) {
      if (!entry.id || entry.deleted || entry.primary) continue;
      if (!isWritableCalendarRole(entry.accessRole)) continue;

      if (entry.description?.includes(CALENDAR_DESCRIPTION_MARKER)) {
        markedMatch = entry;
        break;
      }

      if (
        !ownedNameMatch &&
        entry.accessRole === 'owner' &&
        entry.summary?.trim() === targetName
      ) {
        ownedNameMatch = entry;
      }
    }

    if (markedMatch) break;

    const nextToken = response.nextPageToken;
    if (!nextToken || seenTokens.has(nextToken)) break;
    seenTokens.add(nextToken);
    pageToken = nextToken;
  }

  const matched = markedMatch ?? ownedNameMatch;
  if (matched) {
    return {
      calendarId: matched.id,
      calendarName: matched.summary || targetName,
      created: false,
    };
  }

  const created = await calendarFetch<GoogleCalendarListEntry>({
    accessToken,
    path: '/calendars',
    method: 'POST',
    body: {
      summary: targetName,
      description: `Managed by Nurse Schedule Planner ${CALENDAR_DESCRIPTION_MARKER}`,
      timeZone: getLocalTimeZone(),
    },
    fetchFn,
    sleepFn,
  });

  return {
    calendarId: created.id,
    calendarName: created.summary || targetName,
    created: true,
  };
}

function isRemoteShiftKey(value: unknown): value is RemoteShiftKey {
  return value === 'night' || value === 'day' || value === 'evening' || value === 'leave';
}

function isShiftId(value: unknown): value is ShiftId {
  return value === 'night' || value === 'day' || value === 'evening';
}

function isLeaveType(value: unknown): value is LeaveType {
  return typeof value === 'string' && (LEAVE_TYPES as readonly string[]).includes(value);
}

function formatEventDescription(note: string | undefined): string {
  const trimmed = note?.trim();
  if (!trimmed) return EVENT_DESCRIPTION_FOOTER;
  return `${trimmed}\n\n${EVENT_DESCRIPTION_FOOTER}`;
}

function extractNoteFromDescription(description: string | undefined): string {
  if (!description) return '';
  const normalized = description.replace(/\r\n/g, '\n').trim();
  if (!normalized || normalized === EVENT_DESCRIPTION_FOOTER) return '';

  const footerSuffix = `\n\n${EVENT_DESCRIPTION_FOOTER}`;
  if (normalized.endsWith(footerSuffix)) {
    return normalized.slice(0, -footerSuffix.length).trim();
  }
  const singleNewlineFooter = `\n${EVENT_DESCRIPTION_FOOTER}`;
  if (normalized.endsWith(singleNewlineFooter)) {
    return normalized.slice(0, -singleNewlineFooter.length).trim();
  }
  return normalized;
}

function buildShiftSummary(
  shiftId: ShiftId,
  isOT: boolean,
  prefix: string,
  lang: Language,
): string {
  const cleanPrefix = prefix.trim();
  const otTag = isOT ? '[OT]' : '';
  const shiftLabel = SHIFT_LABELS[lang][shiftId];
  const timeRange = SHIFT_DEFINITIONS[shiftId].timeRangeLabel;

  const head = [cleanPrefix, otTag, shiftLabel].filter(Boolean).join(' ');
  return `${head} (${timeRange})`;
}

function buildLeaveSummary(leave: LeaveType, prefix: string, lang: Language): string {
  const cleanPrefix = prefix.trim();
  const leaveLabel = LEAVE_LABELS[lang][leave];
  return [cleanPrefix, leaveLabel].filter(Boolean).join(' ');
}

function sortCanonicalShifts(shifts: readonly ShiftAssignment[]): ShiftAssignment[] {
  const byId = new Map<ShiftId, ShiftAssignment>();
  for (const shift of shifts) {
    if (isShiftId(shift.id)) {
      byId.set(shift.id, { id: shift.id, isOT: Boolean(shift.isOT) });
    }
  }
  const ordered: ShiftAssignment[] = [];
  for (const id of SHIFT_ORDER) {
    const found = byId.get(id);
    if (found) ordered.push(found);
  }
  return ordered;
}

function buildDesiredEventsForMonth(
  days: Record<string, DaySchedule>,
  monthPrefix: string,
  syncSettings: SyncSettings,
  lang: Language,
  timeZone: string,
): Map<string, DesiredCalendarEvent> {
  const desired = new Map<string, DesiredCalendarEvent>();
  const prefix = syncSettings.eventTagPrefix ?? '';

  for (const [dateKey, day] of Object.entries(days)) {
    if (!day || !isValidDateKey(dateKey) || !dateKey.startsWith(monthPrefix)) continue;

    const description = formatEventDescription(day.note);
    const canonicalShifts = sortCanonicalShifts(day.shifts ?? []);

    for (const shift of canonicalShifts) {
      const def = SHIFT_DEFINITIONS[shift.id];
      const { start, end } = getShiftZonedRange(dateKey, shift.id, timeZone);
      const compositeKey = `${dateKey}::${shift.id}`;

      desired.set(compositeKey, {
        summary: buildShiftSummary(shift.id, shift.isOT, prefix, lang),
        description,
        colorId: shift.isOT ? def.googleOtColorId : def.googleColorId,
        start: {
          dateTime: toGoogleCalendarDateTime(start),
          timeZone,
        },
        end: {
          dateTime: toGoogleCalendarDateTime(end),
          timeZone,
        },
        extendedProperties: {
          private: {
            app: APP_PROPERTY_VALUE,
            version: '1',
            dateKey,
            shiftId: shift.id,
            isOT: String(Boolean(shift.isOT)),
            leave: '',
          },
        },
      });
    }

    if (syncSettings.syncLeaveEvents && day.leave && isLeaveType(day.leave)) {
      const compositeKey = `${dateKey}::leave`;
      desired.set(compositeKey, {
        summary: buildLeaveSummary(day.leave, prefix, lang),
        description,
        colorId: LEAVE_GOOGLE_COLOR_ID,
        start: { date: dateKey },
        end: { date: addDays(dateKey, 1) },
        extendedProperties: {
          private: {
            app: APP_PROPERTY_VALUE,
            version: '1',
            dateKey,
            shiftId: 'leave',
            isOT: 'false',
            leave: day.leave,
          },
        },
      });
    }
  }

  return desired;
}

function compareUpdatedTimestamps(a: string | undefined, b: string | undefined): number {
  const aTime = a ? Date.parse(a) : NaN;
  const bTime = b ? Date.parse(b) : NaN;
  if (Number.isFinite(aTime) && Number.isFinite(bTime)) {
    return aTime - bTime;
  }
  return (a ?? '').localeCompare(b ?? '');
}

async function listAppEventsForMonth(options: {
  accessToken: string;
  calendarId: string;
  year: number;
  month: number;
  timeZone: string;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
}): Promise<{
  monthPrefix: string;
  canonicalByKey: Map<string, FilteredRemoteEvent>;
  duplicates: FilteredRemoteEvent[];
}> {
  const { accessToken, calendarId, year, month, timeZone, fetchFn, sleepFn } = options;
  const { timeMin, timeMax } = getMonthQueryBounds(year, month, timeZone);
  const monthPrefix = `${formatYearMonthKey(year, month)}-`;

  const rawItems: GoogleCalendarEvent[] = [];
  let pageToken: string | undefined;
  const seenTokens = new Set<string>();

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await calendarFetch<GoogleEventsListResponse>({
      accessToken,
      path: `/calendars/${encodeURIComponent(calendarId)}/events`,
      method: 'GET',
      query: {
        timeMin,
        timeMax,
        singleEvents: true,
        showDeleted: false,
        maxResults: 250,
        privateExtendedProperty: `${APP_PROPERTY_KEY}=${APP_PROPERTY_VALUE}`,
        pageToken,
      },
      fetchFn,
      sleepFn,
    });

    if (response.items?.length) {
      rawItems.push(...response.items);
    }

    const nextToken = response.nextPageToken;
    if (!nextToken || seenTokens.has(nextToken)) break;
    seenTokens.add(nextToken);
    pageToken = nextToken;
  }

  const canonicalByKey = new Map<string, FilteredRemoteEvent>();
  const duplicates: FilteredRemoteEvent[] = [];

  for (const item of rawItems) {
    if (!item.id || item.status === 'cancelled') continue;

    const priv = item.extendedProperties?.private;
    if (!priv || priv[APP_PROPERTY_KEY] !== APP_PROPERTY_VALUE) continue;

    const dateKey = priv.dateKey;
    const shiftId = priv.shiftId;
    if (
      typeof dateKey !== 'string' ||
      !isValidDateKey(dateKey) ||
      !dateKey.startsWith(monthPrefix) ||
      !isRemoteShiftKey(shiftId)
    ) {
      continue;
    }

    const entry: FilteredRemoteEvent = {
      event: item as GoogleCalendarEvent & { id: string },
      dateKey,
      shiftId,
      compositeKey: `${dateKey}::${shiftId}`,
      priv,
    };

    const existing = canonicalByKey.get(entry.compositeKey);
    if (!existing) {
      canonicalByKey.set(entry.compositeKey, entry);
      continue;
    }

    const cmp = compareUpdatedTimestamps(entry.event.updated, existing.event.updated);
    const entryIsNewer =
      cmp > 0 || (cmp === 0 && entry.event.id.localeCompare(existing.event.id) > 0);

    if (entryIsNewer) {
      duplicates.push(existing);
      canonicalByKey.set(entry.compositeKey, entry);
    } else {
      duplicates.push(entry);
    }
  }

  return { monthPrefix, canonicalByKey, duplicates };
}

function sameDateTimeInstant(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return a === b;
  if (a === b) return true;
  try {
    return Temporal.Instant.from(a).equals(Temporal.Instant.from(b));
  } catch {
    return false;
  }
}

function eventDateTimeMatches(
  existing: GoogleEventDateTime | undefined,
  desired: GoogleEventDateTime,
): boolean {
  if (!existing) return false;

  if (desired.date !== undefined) {
    return (
      existing.date === desired.date &&
      !existing.dateTime
    );
  }

  if (existing.date) return false;
  if (!sameDateTimeInstant(existing.dateTime, desired.dateTime)) return false;
  if (existing.timeZone && desired.timeZone && existing.timeZone !== desired.timeZone) {
    return false;
  }
  return true;
}

function eventsDiffer(existing: GoogleCalendarEvent, desired: DesiredCalendarEvent): boolean {
  if ((existing.summary ?? '') !== desired.summary) return true;
  if ((existing.description ?? '') !== desired.description) return true;
  if ((existing.colorId ?? '') !== desired.colorId) return true;
  if (!eventDateTimeMatches(existing.start, desired.start)) return true;
  if (!eventDateTimeMatches(existing.end, desired.end)) return true;

  const existingPriv = existing.extendedProperties?.private ?? {};
  const desiredPriv = desired.extendedProperties.private;
  for (const key of Object.keys(desiredPriv) as Array<keyof AppEventPrivateProperties>) {
    if ((existingPriv[key] ?? '') !== desiredPriv[key]) {
      return true;
    }
  }

  return false;
}

async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;

  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  const runners: Promise<void>[] = [];

  for (let i = 0; i < workerCount; i += 1) {
    runners.push(
      (async () => {
        while (nextIndex < items.length) {
          const current = items[nextIndex];
          nextIndex += 1;
          await worker(current);
        }
      })(),
    );
  }

  await Promise.all(runners);
}

type SyncOp =
  | { type: 'create'; key: string; body: DesiredCalendarEvent }
  | { type: 'patch'; key: string; eventId: string; body: DesiredCalendarEvent }
  | { type: 'delete'; key: string; eventId: string };

/**
 * Diff-syncs a single month's schedule to Google Calendar.
 * Only ever creates, updates, or deletes events tagged with app=nurse-schedule-planner
 * inside the target YYYY-MM month, self-heals remote duplicates, and executes writes
 * with bounded concurrency (3) and per-operation partial failure isolation.
 */
export async function syncMonthToGoogleCalendar(
  options: SyncMonthOptions,
): Promise<SyncResult> {
  const {
    accessToken,
    calendarId,
    calendarName,
    year,
    month,
    days,
    syncSettings,
    lang,
    timeZone = getLocalTimeZone(),
    onProgress,
    fetchFn,
    sleepFn,
  } = options;

  const { monthPrefix, canonicalByKey, duplicates } = await listAppEventsForMonth({
    accessToken,
    calendarId,
    year,
    month,
    timeZone,
    fetchFn,
    sleepFn,
  });

  const desiredByKey = buildDesiredEventsForMonth(
    days,
    monthPrefix,
    syncSettings,
    lang,
    timeZone,
  );

  const ops: SyncOp[] = [];
  let unchanged = 0;

  for (const [key, desired] of desiredByKey.entries()) {
    const existing = canonicalByKey.get(key);
    if (!existing) {
      ops.push({ type: 'create', key, body: desired });
    } else if (eventsDiffer(existing.event, desired)) {
      ops.push({ type: 'patch', key, eventId: existing.event.id, body: desired });
    } else {
      unchanged += 1;
    }
  }

  for (const [key, existing] of canonicalByKey.entries()) {
    if (!desiredByKey.has(key)) {
      ops.push({ type: 'delete', key, eventId: existing.event.id });
    }
  }

  for (const duplicate of duplicates) {
    ops.push({ type: 'delete', key: duplicate.compositeKey, eventId: duplicate.event.id });
  }

  let created = 0;
  let updated = 0;
  let deleted = 0;
  let failed = 0;
  const errors: string[] = [];

  const total = ops.length;
  let done = 0;
  const encodedCalendarId = encodeURIComponent(calendarId);

  if (total === 0) {
    onProgress?.(0, 0);
  } else {
    await runWithConcurrency(ops, WRITE_CONCURRENCY, async (op) => {
      try {
        if (op.type === 'create') {
          await calendarFetch({
            accessToken,
            path: `/calendars/${encodedCalendarId}/events`,
            method: 'POST',
            body: op.body,
            fetchFn,
            sleepFn,
          });
          created += 1;
        } else if (op.type === 'patch') {
          await calendarFetch({
            accessToken,
            path: `/calendars/${encodedCalendarId}/events/${encodeURIComponent(op.eventId)}`,
            method: 'PATCH',
            body: op.body,
            fetchFn,
            sleepFn,
          });
          updated += 1;
        } else {
          await calendarFetch({
            accessToken,
            path: `/calendars/${encodedCalendarId}/events/${encodeURIComponent(op.eventId)}`,
            method: 'DELETE',
            fetchFn,
            sleepFn,
          });
          deleted += 1;
        }
      } catch (err) {
        failed += 1;
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${op.type} ${op.key}: ${msg}`);
      } finally {
        done += 1;
        onProgress?.(done, total);
      }
    });
  }

  return {
    created,
    updated,
    deleted,
    unchanged,
    failed,
    calendarName,
    calendarId,
    ...(errors.length > 0 ? { errors } : {}),
  };
}

/**
 * Fetches app-tagged events for a single month from Google Calendar and reconstructs
 * a strictly month-scoped RestorePreview ready for Merge or Replace Month.
 */
export async function fetchMonthRestorePreview(
  options: FetchMonthRestorePreviewOptions,
): Promise<RestorePreview> {
  const {
    accessToken,
    calendarId,
    calendarName,
    year,
    month,
    timeZone = getLocalTimeZone(),
    fetchFn,
    sleepFn,
  } = options;

  const yearMonth = formatYearMonthKey(year, month);
  const { canonicalByKey } = await listAppEventsForMonth({
    accessToken,
    calendarId,
    year,
    month,
    timeZone,
    fetchFn,
    sleepFn,
  });

  const eventsByDate = new Map<string, FilteredRemoteEvent[]>();
  for (const entry of canonicalByKey.values()) {
    const list = eventsByDate.get(entry.dateKey);
    if (list) {
      list.push(entry);
    } else {
      eventsByDate.set(entry.dateKey, [entry]);
    }
  }

  const days: Record<string, DaySchedule> = {};
  let shiftCount = 0;
  let leaveCount = 0;

  const sortedDateKeys = [...eventsByDate.keys()].sort();
  for (const dateKey of sortedDateKeys) {
    const entries = eventsByDate.get(dateKey)!;
    const rawShifts: ShiftAssignment[] = [];
    let leave: LeaveType | null = null;
    let latestUpdated: string | undefined;
    let noteCandidate = '';
    let noteUpdated: string | undefined;

    for (const entry of entries) {
      const updated = entry.event.updated;
      if (updated && (!latestUpdated || compareUpdatedTimestamps(updated, latestUpdated) > 0)) {
        latestUpdated = updated;
      }

      if (entry.shiftId === 'leave') {
        if (isLeaveType(entry.priv.leave)) {
          leave = entry.priv.leave;
        }
      } else if (isShiftId(entry.shiftId)) {
        rawShifts.push({
          id: entry.shiftId,
          isOT: entry.priv.isOT === 'true',
        });
      }

      const extractedNote = extractNoteFromDescription(entry.event.description);
      if (extractedNote) {
        if (!noteCandidate || compareUpdatedTimestamps(updated, noteUpdated) >= 0) {
          noteCandidate = extractedNote;
          noteUpdated = updated;
        }
      }
    }

    const shifts = sortCanonicalShifts(rawShifts);
    if (shifts.length === 0 && !leave && !noteCandidate) {
      continue;
    }

    const daySchedule: DaySchedule = {
      dateKey,
      shifts,
      ...(leave ? { leave } : {}),
      ...(noteCandidate ? { note: noteCandidate } : {}),
      updatedAt: latestUpdated ?? new Date().toISOString(),
    };

    days[dateKey] = daySchedule;
    shiftCount += shifts.length;
    if (leave) leaveCount += 1;
  }

  return {
    yearMonth,
    calendarName,
    calendarId,
    dayCount: Object.keys(days).length,
    shiftCount,
    leaveCount,
    days,
  };
}
