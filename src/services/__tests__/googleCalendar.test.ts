import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SYNC_SETTINGS,
  LEAVE_GOOGLE_COLOR_ID,
  SHIFT_DEFINITIONS,
  type DaySchedule,
  type SyncSettings,
} from '../../types/schedule';
import {
  APP_PROPERTY_KEY,
  APP_PROPERTY_VALUE,
  CALENDAR_DESCRIPTION_MARKER,
  GoogleCalendarApiError,
  calendarFetch,
  ensureDedicatedCalendar,
  fetchMonthRestorePreview,
  syncMonthToGoogleCalendar,
} from '../googleCalendar';
import {
  DEDICATED_SCOPES,
  GIS_SCRIPT_URL,
  GoogleAuthError,
  PRIMARY_EXTRA_SCOPE,
  getConfiguredClientId,
  hasRequiredScopes,
  isSessionValid,
  loadGisScript,
  requestGoogleSignIn,
  revokeGoogleSession,
} from '../googleAuth';

interface RecordedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function makeJsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  const payload = status === 204 ? null : JSON.stringify(body);
  return new Response(payload, {
    status,
    headers:
      status === 204
        ? headers
        : {
            'Content-Type': 'application/json',
            ...headers,
          },
  });
}

function createMockFetch(
  handler: (req: RecordedRequest, index: number) => Response | Promise<Response>,
) {
  const requests: RecordedRequest[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();
    const rawHeaders = (init?.headers ?? {}) as Record<string, string>;
    let parsedBody: unknown = undefined;
    if (typeof init?.body === 'string' && init.body.length > 0) {
      try {
        parsedBody = JSON.parse(init.body);
      } catch {
        parsedBody = init.body;
      }
    }
    const req: RecordedRequest = {
      url,
      method,
      headers: rawHeaders,
      body: parsedBody,
    };
    const index = requests.length;
    requests.push(req);
    return handler(req, index);
  };
  return { fetchFn, requests };
}

const BASE_SYNC_SETTINGS: SyncSettings = {
  ...DEFAULT_SYNC_SETTINGS,
  dedicatedCalendarName: 'Nurse Schedule',
  eventTagPrefix: '[Nurse]',
  syncLeaveEvents: true,
};

describe('googleCalendar service', () => {
  describe('ensureDedicatedCalendar', () => {
    it('reuses a valid writable savedCalendarId and URI-encodes special characters', async () => {
      const savedId = 'nurse+ward@group.calendar.google.com';
      const { fetchFn, requests } = createMockFetch((req) => {
        if (
          req.method === 'GET' &&
          req.url.endsWith(`/users/me/calendarList/${encodeURIComponent(savedId)}`)
        ) {
          return makeJsonResponse({
            id: savedId,
            summary: 'Nurse Schedule',
            accessRole: 'owner',
          });
        }
        throw new Error(`Unexpected request: ${req.method} ${req.url}`);
      });

      const result = await ensureDedicatedCalendar({
        accessToken: 'tok-1',
        calendarName: 'Nurse Schedule',
        savedCalendarId: savedId,
        fetchFn,
      });

      expect(result).toEqual({
        calendarId: savedId,
        calendarName: 'Nurse Schedule',
        created: false,
      });
      expect(requests).toHaveLength(1);
      expect(requests[0].url).toContain(encodeURIComponent(savedId));
    });

    it('recovers from 404 stale savedCalendarId, paginates calendarList, skips read-only calendars, and reuses marked writable calendar', async () => {
      const { fetchFn, requests } = createMockFetch((req) => {
        const parsed = new URL(req.url);
        if (parsed.pathname.endsWith('/users/me/calendarList/stale-cal-id')) {
          return makeJsonResponse({ error: { message: 'Not Found' } }, 404);
        }
        if (parsed.pathname.endsWith('/users/me/calendarList') && !parsed.searchParams.get('pageToken')) {
          return makeJsonResponse({
            items: [
              {
                id: 'primary-cal',
                summary: 'Nurse Schedule',
                description: `Personal ${CALENDAR_DESCRIPTION_MARKER}`,
                accessRole: 'owner',
                primary: true,
              },
              {
                id: 'shared-readonly',
                summary: 'Nurse Schedule',
                description: `Shared ward ${CALENDAR_DESCRIPTION_MARKER}`,
                accessRole: 'reader',
              },
            ],
            nextPageToken: 'page-2',
          });
        }
        if (parsed.pathname.endsWith('/users/me/calendarList') && parsed.searchParams.get('pageToken') === 'page-2') {
          return makeJsonResponse({
            items: [
              {
                id: 'dedicated-real-id',
                summary: 'My Ward Shifts',
                description: `Managed by Nurse Schedule Planner ${CALENDAR_DESCRIPTION_MARKER}`,
                accessRole: 'writer',
              },
            ],
          });
        }
        throw new Error(`Unexpected request: ${req.method} ${req.url}`);
      });

      const result = await ensureDedicatedCalendar({
        accessToken: 'tok-1',
        calendarName: 'Nurse Schedule',
        savedCalendarId: 'stale-cal-id',
        fetchFn,
      });

      expect(result).toEqual({
        calendarId: 'dedicated-real-id',
        calendarName: 'My Ward Shifts',
        created: false,
      });
      expect(requests).toHaveLength(3);
    });

    it('creates a new dedicated calendar when only read-only calendars match by name', async () => {
      const { fetchFn, requests } = createMockFetch((req) => {
        const parsed = new URL(req.url);
        if (req.method === 'GET' && parsed.pathname.endsWith('/users/me/calendarList')) {
          return makeJsonResponse({
            items: [
              {
                id: 'ro-cal',
                summary: 'Nurse Schedule',
                accessRole: 'reader',
              },
              {
                id: 'fb-cal',
                summary: 'Nurse Schedule',
                accessRole: 'freeBusyReader',
              },
            ],
          });
        }
        if (req.method === 'POST' && parsed.pathname.endsWith('/calendars')) {
          return makeJsonResponse({
            id: 'new-cal-id',
            summary: 'Nurse Schedule',
          });
        }
        throw new Error(`Unexpected request: ${req.method} ${req.url}`);
      });

      const result = await ensureDedicatedCalendar({
        accessToken: 'tok-1',
        calendarName: 'Nurse Schedule',
        fetchFn,
      });

      expect(result).toEqual({
        calendarId: 'new-cal-id',
        calendarName: 'Nurse Schedule',
        created: true,
      });
      const postReq = requests.find((r) => r.method === 'POST');
      expect(postReq).toBeDefined();
      expect(postReq!.body).toMatchObject({
        summary: 'Nurse Schedule',
        description: expect.stringContaining(CALENDAR_DESCRIPTION_MARKER),
      });
    });
  });

  describe('±1d boundary safety, RFC 3339 serialization, and pagination', () => {
    it('does not delete Nov 30 or Jan 1 boundary shifts when syncing Dec, and serializes Dec 31 evening without [Zone] suffix', async () => {
      const days: Record<string, DaySchedule> = {
        '2026-12-31': {
          dateKey: '2026-12-31',
          shifts: [{ id: 'evening', isOT: false }],
          note: 'New Year Eve shift',
          updatedAt: '2026-12-20T00:00:00.000Z',
        },
        // Out-of-month entry in local store must also be ignored by Dec sync
        '2027-01-01': {
          dateKey: '2027-01-01',
          shifts: [{ id: 'night', isOT: false }],
          updatedAt: '2026-12-20T00:00:00.000Z',
        },
      };

      const { fetchFn, requests } = createMockFetch((req) => {
        const parsed = new URL(req.url);
        if (req.method === 'GET' && parsed.pathname.endsWith('/events')) {
          const token = parsed.searchParams.get('pageToken');
          if (!token) {
            return makeJsonResponse({
              items: [
                // Nov 30 evening shift (16:00-00:00 rolls into Dec 1 00:00)
                {
                  id: 'evt-nov-30-evening',
                  updated: '2026-11-29T10:00:00.000Z',
                  summary: '[Nurse] Evening (16:00–00:00)',
                  start: { dateTime: '2026-11-30T16:00:00+07:00', timeZone: 'Asia/Bangkok' },
                  end: { dateTime: '2026-12-01T00:00:00+07:00', timeZone: 'Asia/Bangkok' },
                  extendedProperties: {
                    private: {
                      [APP_PROPERTY_KEY]: APP_PROPERTY_VALUE,
                      version: '1',
                      dateKey: '2026-11-30',
                      shiftId: 'evening',
                      isOT: 'false',
                      leave: '',
                    },
                  },
                },
              ],
              nextPageToken: 'events-page-2',
            });
          }
          if (token === 'events-page-2') {
            return makeJsonResponse({
              items: [
                // Jan 1 night shift (00:00-08:00) returned due to +1d buffer
                {
                  id: 'evt-jan-1-night',
                  updated: '2026-12-15T10:00:00.000Z',
                  summary: '[Nurse] Night (00:00–08:00)',
                  start: { dateTime: '2027-01-01T00:00:00+07:00', timeZone: 'Asia/Bangkok' },
                  end: { dateTime: '2027-01-01T08:00:00+07:00', timeZone: 'Asia/Bangkok' },
                  extendedProperties: {
                    private: {
                      [APP_PROPERTY_KEY]: APP_PROPERTY_VALUE,
                      version: '1',
                      dateKey: '2027-01-01',
                      shiftId: 'night',
                      isOT: 'false',
                      leave: '',
                    },
                  },
                },
              ],
            });
          }
        }
        if (req.method === 'POST' && parsed.pathname.endsWith('/events')) {
          return makeJsonResponse({ id: 'evt-dec-31-evening' }, 200);
        }
        throw new Error(`Unexpected request: ${req.method} ${req.url}`);
      });

      const result = await syncMonthToGoogleCalendar({
        accessToken: 'tok-1',
        calendarId: 'cal-123',
        calendarName: 'Nurse Schedule',
        year: 2026,
        month: 12,
        days,
        syncSettings: BASE_SYNC_SETTINGS,
        lang: 'en',
        timeZone: 'Asia/Bangkok',
        fetchFn,
        sleepFn: async () => {},
      });

      expect(result).toMatchObject({
        created: 1,
        updated: 0,
        deleted: 0,
        unchanged: 0,
        failed: 0,
      });

      // Verify ±1d query parameters on GET events.list
      const firstListUrl = new URL(requests[0].url);
      expect(firstListUrl.searchParams.get('timeMin')).toBe('2026-11-30T00:00:00+07:00');
      expect(firstListUrl.searchParams.get('timeMax')).toBe('2027-01-02T00:00:00+07:00');
      expect(firstListUrl.searchParams.get('singleEvents')).toBe('true');
      expect(firstListUrl.searchParams.get('showDeleted')).toBe('false');
      expect(firstListUrl.searchParams.get('maxResults')).toBe('250');
      expect(firstListUrl.searchParams.get('privateExtendedProperty')).toBe(
        `${APP_PROPERTY_KEY}=${APP_PROPERTY_VALUE}`,
      );

      // Verify NO DELETE was called for Nov 30 or Jan 1
      expect(requests.filter((r) => r.method === 'DELETE')).toHaveLength(0);

      // Verify Dec 31 evening rollover & absence of RFC 9557 [Asia/Bangkok] bracketed zone
      const postReq = requests.find((r) => r.method === 'POST');
      expect(postReq).toBeDefined();
      const body = postReq!.body as {
        summary: string;
        start: { dateTime: string; timeZone: string };
        end: { dateTime: string; timeZone: string };
        colorId: string;
        extendedProperties: { private: Record<string, string> };
      };
      expect(body.summary).toBe('[Nurse] Evening (16:00–00:00)');
      expect(body.start).toEqual({
        dateTime: '2026-12-31T16:00:00+07:00',
        timeZone: 'Asia/Bangkok',
      });
      expect(body.end).toEqual({
        dateTime: '2027-01-01T00:00:00+07:00',
        timeZone: 'Asia/Bangkok',
      });
      expect(body.start.dateTime).not.toContain('[');
      expect(body.end.dateTime).not.toContain('[');
      expect(body.colorId).toBe(SHIFT_DEFINITIONS.evening.googleColorId);
      expect(body.extendedProperties.private).toEqual({
        app: APP_PROPERTY_VALUE,
        version: '1',
        dateKey: '2026-12-31',
        shiftId: 'evening',
        isOT: 'false',
        leave: '',
      });
    });
  });

  describe('diff sync, duplicate self-healing, personal event safety, and bounded concurrency', () => {
    it('creates, patches, keeps unchanged, deletes stale app events, self-heals duplicates, and NEVER touches personal events', async () => {
      const days: Record<string, DaySchedule> = {
        // Unchanged day shift
        '2026-12-01': {
          dateKey: '2026-12-01',
          shifts: [{ id: 'day', isOT: false }],
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        // Patched night shift (now OT + note) with remote duplicate to self-heal
        '2026-12-02': {
          dateKey: '2026-12-02',
          shifts: [{ id: 'night', isOT: true }],
          note: 'ICU cover',
          updatedAt: '2026-12-02T00:00:00.000Z',
        },
        // New all-day leave event
        '2026-12-03': {
          dateKey: '2026-12-03',
          shifts: [],
          leave: 'vacation',
          note: 'Family trip',
          updatedAt: '2026-12-03T00:00:00.000Z',
        },
      };

      const { fetchFn, requests } = createMockFetch((req) => {
        const parsed = new URL(req.url);
        if (req.method === 'GET' && parsed.pathname.endsWith('/events')) {
          return makeJsonResponse({
            items: [
              // Identical unchanged event on Dec 1
              {
                id: 'evt-unchanged',
                updated: '2026-12-01T05:00:00.000Z',
                summary: '[Nurse] Day (08:00–16:00)',
                description: 'Managed by Nurse Schedule Planner',
                colorId: SHIFT_DEFINITIONS.day.googleColorId,
                start: { dateTime: '2026-12-01T08:00:00+07:00', timeZone: 'Asia/Bangkok' },
                end: { dateTime: '2026-12-01T16:00:00+07:00', timeZone: 'Asia/Bangkok' },
                extendedProperties: {
                  private: {
                    app: APP_PROPERTY_VALUE,
                    version: '1',
                    dateKey: '2026-12-01',
                    shiftId: 'day',
                    isOT: 'false',
                    leave: '',
                  },
                },
              },
              // Older duplicate on Dec 2 (should be deleted)
              {
                id: 'evt-dup-older',
                updated: '2026-12-01T01:00:00.000Z',
                summary: '[Nurse] Night (00:00–08:00)',
                description: 'Managed by Nurse Schedule Planner',
                colorId: SHIFT_DEFINITIONS.night.googleColorId,
                start: { dateTime: '2026-12-02T00:00:00+07:00', timeZone: 'Asia/Bangkok' },
                end: { dateTime: '2026-12-02T08:00:00+07:00', timeZone: 'Asia/Bangkok' },
                extendedProperties: {
                  private: {
                    app: APP_PROPERTY_VALUE,
                    version: '1',
                    dateKey: '2026-12-02',
                    shiftId: 'night',
                    isOT: 'false',
                    leave: '',
                  },
                },
              },
              // Newer canonical event on Dec 2 (should be patched to OT + note)
              {
                id: 'evt-dup-newer',
                updated: '2026-12-02T09:00:00.000Z',
                summary: '[Nurse] Night (00:00–08:00)',
                description: 'Managed by Nurse Schedule Planner',
                colorId: SHIFT_DEFINITIONS.night.googleColorId,
                start: { dateTime: '2026-12-02T00:00:00+07:00', timeZone: 'Asia/Bangkok' },
                end: { dateTime: '2026-12-02T08:00:00+07:00', timeZone: 'Asia/Bangkok' },
                extendedProperties: {
                  private: {
                    app: APP_PROPERTY_VALUE,
                    version: '1',
                    dateKey: '2026-12-02',
                    shiftId: 'night',
                    isOT: 'false',
                    leave: '',
                  },
                },
              },
              // Removed app-owned shift on Dec 5 (should be deleted)
              {
                id: 'evt-removed',
                updated: '2026-12-01T02:00:00.000Z',
                summary: '[Nurse] Evening (16:00–00:00)',
                start: { dateTime: '2026-12-05T16:00:00+07:00', timeZone: 'Asia/Bangkok' },
                end: { dateTime: '2026-12-06T00:00:00+07:00', timeZone: 'Asia/Bangkok' },
                extendedProperties: {
                  private: {
                    app: APP_PROPERTY_VALUE,
                    version: '1',
                    dateKey: '2026-12-05',
                    shiftId: 'evening',
                    isOT: 'false',
                    leave: '',
                  },
                },
              },
              // Untagged personal event (MUST NEVER be deleted or patched)
              {
                id: 'evt-personal-dentist',
                updated: '2026-12-01T03:00:00.000Z',
                summary: 'Dentist Appointment',
                start: { dateTime: '2026-12-05T10:00:00+07:00', timeZone: 'Asia/Bangkok' },
                end: { dateTime: '2026-12-05T11:00:00+07:00', timeZone: 'Asia/Bangkok' },
              },
              // Event owned by another app (MUST NEVER be touched)
              {
                id: 'evt-other-app',
                updated: '2026-12-01T03:00:00.000Z',
                summary: 'Other App Event',
                extendedProperties: {
                  private: {
                    app: 'some-other-app',
                    dateKey: '2026-12-05',
                    shiftId: 'day',
                  },
                },
              },
            ],
          });
        }
        if (req.method === 'POST') return makeJsonResponse({ id: 'evt-created-leave' }, 200);
        if (req.method === 'PATCH') return makeJsonResponse({ id: 'evt-dup-newer' }, 200);
        if (req.method === 'DELETE') return makeJsonResponse(undefined, 204);
        throw new Error(`Unexpected request: ${req.method} ${req.url}`);
      });

      const progressCalls: Array<[number, number]> = [];
      const result = await syncMonthToGoogleCalendar({
        accessToken: 'tok-1',
        calendarId: 'primary',
        calendarName: 'Primary',
        year: 2026,
        month: 12,
        days,
        syncSettings: BASE_SYNC_SETTINGS,
        lang: 'en',
        timeZone: 'Asia/Bangkok',
        onProgress: (done, total) => progressCalls.push([done, total]),
        fetchFn,
        sleepFn: async () => {},
      });

      expect(result).toEqual({
        created: 1,
        updated: 1,
        deleted: 2,
        unchanged: 1,
        failed: 0,
        calendarName: 'Primary',
        calendarId: 'primary',
      });

      // Verify progress reported 4 total ops
      expect(progressCalls).toHaveLength(4);
      expect(progressCalls[progressCalls.length - 1]).toEqual([4, 4]);

      // Verify created all-day leave event
      const postReq = requests.find((r) => r.method === 'POST');
      expect(postReq?.body).toEqual({
        summary: '[Nurse] Vacation',
        description: 'Family trip\n\nManaged by Nurse Schedule Planner',
        colorId: LEAVE_GOOGLE_COLOR_ID,
        start: { date: '2026-12-03' },
        end: { date: '2026-12-04' },
        extendedProperties: {
          private: {
            app: APP_PROPERTY_VALUE,
            version: '1',
            dateKey: '2026-12-03',
            shiftId: 'leave',
            isOT: 'false',
            leave: 'vacation',
          },
        },
      });

      // Verify patched OT event hit canonical newer ID and set colorId '11'
      const patchReq = requests.find((r) => r.method === 'PATCH');
      expect(patchReq?.url).toContain('/events/evt-dup-newer');
      expect(patchReq?.body).toMatchObject({
        summary: '[Nurse] [OT] Night (00:00–08:00)',
        description: 'ICU cover\n\nManaged by Nurse Schedule Planner',
        colorId: '11',
        extendedProperties: {
          private: {
            app: APP_PROPERTY_VALUE,
            version: '1',
            dateKey: '2026-12-02',
            shiftId: 'night',
            isOT: 'true',
            leave: '',
          },
        },
      });

      // Verify DELETE hit only evt-removed and evt-dup-older, never personal or other-app events
      const deletedUrls = requests.filter((r) => r.method === 'DELETE').map((r) => r.url);
      expect(deletedUrls).toHaveLength(2);
      expect(deletedUrls.some((u) => u.endsWith('/events/evt-removed'))).toBe(true);
      expect(deletedUrls.some((u) => u.endsWith('/events/evt-dup-older'))).toBe(true);
      expect(deletedUrls.some((u) => u.includes('evt-personal-dentist'))).toBe(false);
      expect(deletedUrls.some((u) => u.includes('evt-other-app'))).toBe(false);
    });

    it('bounds write concurrency to 3 when creating many events', async () => {
      const days: Record<string, DaySchedule> = {};
      for (let d = 1; d <= 9; d += 1) {
        const key = `2026-12-${String(d).padStart(2, '0')}`;
        days[key] = {
          dateKey: key,
          shifts: [{ id: 'day', isOT: false }],
          updatedAt: '2026-12-01T00:00:00.000Z',
        };
      }

      let inFlight = 0;
      let maxInFlight = 0;

      const { fetchFn } = createMockFetch(async (req) => {
        if (req.method === 'GET') {
          return makeJsonResponse({ items: [] });
        }
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 10));
        inFlight -= 1;
        return makeJsonResponse({ id: 'ok' }, 200);
      });

      const result = await syncMonthToGoogleCalendar({
        accessToken: 'tok-1',
        calendarId: 'cal-1',
        calendarName: 'Nurse Schedule',
        year: 2026,
        month: 12,
        days,
        syncSettings: BASE_SYNC_SETTINGS,
        lang: 'en',
        timeZone: 'Asia/Bangkok',
        fetchFn,
        sleepFn: async () => {},
      });

      expect(result.created).toBe(9);
      expect(maxInFlight).toBeLessThanOrEqual(3);
      expect(maxInFlight).toBeGreaterThanOrEqual(2);
    });
  });

  describe('retry backoff and partial failure reporting', () => {
    it('retries HTTP 429 and 403 userRateLimitExceeded with exponential backoff', async () => {
      const delays: number[] = [];
      let attempts = 0;

      const { fetchFn } = createMockFetch(() => {
        attempts += 1;
        if (attempts === 1) {
          return makeJsonResponse({ error: { message: 'Rate Limit Exceeded' } }, 429);
        }
        if (attempts === 2) {
          return makeJsonResponse(
            {
              error: {
                message: 'User Rate Limit Exceeded',
                errors: [{ reason: 'userRateLimitExceeded' }],
              },
            },
            403,
          );
        }
        return makeJsonResponse({ ok: true }, 200);
      });

      const data = await calendarFetch<{ ok: boolean }>({
        accessToken: 'tok-1',
        path: '/users/me/calendarList',
        fetchFn,
        sleepFn: async (ms) => {
          delays.push(ms);
        },
      });

      expect(data).toEqual({ ok: true });
      expect(attempts).toBe(3);
      expect(delays).toEqual([300, 600]);
    });

    it('reports per-operation failures in failed without crashing remaining writes', async () => {
      const days: Record<string, DaySchedule> = {
        '2026-12-01': {
          dateKey: '2026-12-01',
          shifts: [{ id: 'day', isOT: false }],
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        '2026-12-02': {
          dateKey: '2026-12-02',
          shifts: [{ id: 'evening', isOT: false }],
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        '2026-12-03': {
          dateKey: '2026-12-03',
          shifts: [{ id: 'night', isOT: false }],
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      };

      const { fetchFn } = createMockFetch((req) => {
        if (req.method === 'GET') {
          return makeJsonResponse({ items: [] });
        }
        const body = req.body as {
          extendedProperties?: { private?: { dateKey?: string } };
        };
        if (body.extendedProperties?.private?.dateKey === '2026-12-02') {
          return makeJsonResponse({ error: { message: 'Quota exceeded persistently' } }, 429);
        }
        return makeJsonResponse({ id: 'created-ok' }, 200);
      });

      const delays: number[] = [];
      const result = await syncMonthToGoogleCalendar({
        accessToken: 'tok-1',
        calendarId: 'cal-1',
        calendarName: 'Nurse Schedule',
        year: 2026,
        month: 12,
        days,
        syncSettings: BASE_SYNC_SETTINGS,
        lang: 'en',
        timeZone: 'Asia/Bangkok',
        fetchFn,
        sleepFn: async (ms) => {
          delays.push(ms);
        },
      });

      expect(result.created).toBe(2);
      expect(result.failed).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors![0]).toContain('2026-12-02::evening');
      expect(delays).toEqual([300, 600, 1200]);
    });

    it('throws GoogleCalendarApiError with status 401 without retrying', async () => {
      const delays: number[] = [];
      const { fetchFn, requests } = createMockFetch(() =>
        makeJsonResponse({ error: { message: 'Invalid Credentials' } }, 401),
      );

      await expect(
        calendarFetch({
          accessToken: 'expired',
          path: '/users/me/calendarList',
          fetchFn,
          sleepFn: async (ms) => {
            delays.push(ms);
          },
        }),
      ).rejects.toMatchObject({
        name: 'GoogleCalendarApiError',
        status: 401,
      } satisfies Partial<GoogleCalendarApiError>);

      expect(requests).toHaveLength(1);
      expect(delays).toHaveLength(0);
    });

    it('retries HTTP 503 respecting Retry-After header and omits leave events when syncLeaveEvents is false', async () => {
      const delays: number[] = [];
      let getCount = 0;

      const { fetchFn, requests } = createMockFetch((req) => {
        if (req.method === 'GET') {
          getCount += 1;
          if (getCount === 1) {
            return makeJsonResponse(
              { error: { message: 'Service Unavailable' } },
              503,
              { 'Retry-After': '2' },
            );
          }
          return makeJsonResponse({ items: [] });
        }
        return makeJsonResponse({ id: 'evt-1' }, 200);
      });

      const result = await syncMonthToGoogleCalendar({
        accessToken: 'tok-1',
        calendarId: 'cal-1',
        calendarName: 'Nurse Schedule',
        year: 2026,
        month: 12,
        days: {
          '2026-12-04': {
            dateKey: '2026-12-04',
            shifts: [{ id: 'day', isOT: false }],
            leave: 'off',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        },
        syncSettings: { ...BASE_SYNC_SETTINGS, syncLeaveEvents: false },
        lang: 'en',
        timeZone: 'Asia/Bangkok',
        fetchFn,
        sleepFn: async (ms) => {
          delays.push(ms);
        },
      });

      expect(delays).toEqual([2000]);
      expect(result.created).toBe(1);
      expect(requests.filter((r) => r.method === 'POST')).toHaveLength(1);
    });
  });

  describe('fetchMonthRestorePreview', () => {
    it('reconstructs canonical shifts, OT flags, leave events, and notes while filtering out boundary & untagged events and deduplicating', async () => {
      const { fetchFn } = createMockFetch((req) => {
        const parsed = new URL(req.url);
        const token = parsed.searchParams.get('pageToken');
        if (!token) {
          return makeJsonResponse({
            items: [
              // Out-of-order shifts on Dec 10 (evening before night) + note
              {
                id: 'e-1',
                updated: '2026-12-10T09:00:00.000Z',
                summary: '[Nurse] [OT] เวรบ่าย (16:00–00:00)',
                description: 'อยู่เวรห้องฉุกเฉิน\n\nManaged by Nurse Schedule Planner',
                extendedProperties: {
                  private: {
                    app: APP_PROPERTY_VALUE,
                    version: '1',
                    dateKey: '2026-12-10',
                    shiftId: 'evening',
                    isOT: 'true',
                    leave: '',
                  },
                },
              },
              {
                id: 'e-2-old',
                updated: '2026-12-09T01:00:00.000Z',
                summary: '[Nurse] เวรดึก (00:00–08:00)',
                description: 'Old note\n\nManaged by Nurse Schedule Planner',
                extendedProperties: {
                  private: {
                    app: APP_PROPERTY_VALUE,
                    version: '1',
                    dateKey: '2026-12-10',
                    shiftId: 'night',
                    isOT: 'true',
                    leave: '',
                  },
                },
              },
              // Newer duplicate for Dec 10 night (isOT=false should win!)
              {
                id: 'e-2-new',
                updated: '2026-12-10T08:00:00.000Z',
                summary: '[Nurse] เวรดึก (00:00–08:00)',
                description: 'Managed by Nurse Schedule Planner',
                extendedProperties: {
                  private: {
                    app: APP_PROPERTY_VALUE,
                    version: '1',
                    dateKey: '2026-12-10',
                    shiftId: 'night',
                    isOT: 'false',
                    leave: '',
                  },
                },
              },
              // Boundary event from Nov 30 (must be excluded)
              {
                id: 'e-nov-30',
                updated: '2026-11-30T10:00:00.000Z',
                extendedProperties: {
                  private: {
                    app: APP_PROPERTY_VALUE,
                    version: '1',
                    dateKey: '2026-11-30',
                    shiftId: 'evening',
                    isOT: 'false',
                    leave: '',
                  },
                },
              },
            ],
            nextPageToken: 'p2',
          });
        }
        return makeJsonResponse({
          items: [
            // Leave + OT shift coexistence on Dec 12
            {
              id: 'e-leave',
              updated: '2026-12-12T06:00:00.000Z',
              summary: '[Nurse] Day Off',
              description: 'Called in for extra day\n\nManaged by Nurse Schedule Planner',
              start: { date: '2026-12-12' },
              end: { date: '2026-12-13' },
              extendedProperties: {
                private: {
                  app: APP_PROPERTY_VALUE,
                  version: '1',
                  dateKey: '2026-12-12',
                  shiftId: 'leave',
                  isOT: 'false',
                  leave: 'off',
                },
              },
            },
            {
              id: 'e-day-ot',
              updated: '2026-12-12T07:00:00.000Z',
              summary: '[Nurse] [OT] Day (08:00–16:00)',
              description: 'Called in for extra day\n\nManaged by Nurse Schedule Planner',
              extendedProperties: {
                private: {
                  app: APP_PROPERTY_VALUE,
                  version: '1',
                  dateKey: '2026-12-12',
                  shiftId: 'day',
                  isOT: 'true',
                  leave: '',
                },
              },
            },
            // Leave-only day on Dec 15
            {
              id: 'e-sick',
              updated: '2026-12-15T07:00:00.000Z',
              summary: '[Nurse] Sick Leave',
              description: 'Managed by Nurse Schedule Planner',
              start: { date: '2026-12-15' },
              end: { date: '2026-12-16' },
              extendedProperties: {
                private: {
                  app: APP_PROPERTY_VALUE,
                  version: '1',
                  dateKey: '2026-12-15',
                  shiftId: 'leave',
                  isOT: 'false',
                  leave: 'sick',
                },
              },
            },
            // Untagged personal event (must be excluded)
            {
              id: 'e-personal',
              summary: 'Lunch with friends',
            },
          ],
        });
      });

      const preview = await fetchMonthRestorePreview({
        accessToken: 'tok-1',
        calendarId: 'cal-1',
        calendarName: 'Nurse Schedule',
        year: 2026,
        month: 12,
        timeZone: 'Asia/Bangkok',
        fetchFn,
        sleepFn: async () => {},
      });

      expect(preview.yearMonth).toBe('2026-12');
      expect(preview.calendarId).toBe('cal-1');
      expect(preview.calendarName).toBe('Nurse Schedule');
      expect(preview.dayCount).toBe(3);
      expect(preview.shiftCount).toBe(3);
      expect(preview.leaveCount).toBe(2);

      // Canonical order: night -> evening, deduped night has isOT: false, Thai note restored
      expect(preview.days['2026-12-10']).toEqual({
        dateKey: '2026-12-10',
        shifts: [
          { id: 'night', isOT: false },
          { id: 'evening', isOT: true },
        ],
        note: 'อยู่เวรห้องฉุกเฉิน',
        updatedAt: '2026-12-10T09:00:00.000Z',
      });

      expect(preview.days['2026-12-12']).toEqual({
        dateKey: '2026-12-12',
        shifts: [{ id: 'day', isOT: true }],
        leave: 'off',
        note: 'Called in for extra day',
        updatedAt: '2026-12-12T07:00:00.000Z',
      });

      expect(preview.days['2026-12-15']).toEqual({
        dateKey: '2026-12-15',
        shifts: [],
        leave: 'sick',
        updatedAt: '2026-12-15T07:00:00.000Z',
      });

      expect(preview.days['2026-11-30']).toBeUndefined();
    });
  });
});

describe('googleAuth service', () => {
  afterEach(() => {
    delete (window as unknown as { google?: unknown }).google;
    vi.restoreAllMocks();
  });

  it('resolves clientId from override before env', () => {
    expect(getConfiguredClientId('  my-client-id.apps.googleusercontent.com  ')).toBe(
      'my-client-id.apps.googleusercontent.com',
    );
    expect(getConfiguredClientId('   ')).toBe('');
  });

  it('validates session expiry and required scopes accurately', () => {
    const validSession = {
      accessToken: 'abc',
      expiresAt: Date.now() + 60_000,
      grantedScopes: DEDICATED_SCOPES.join(' '),
      user: { email: 'nurse@example.com' },
    };
    const expiredSession = { ...validSession, expiresAt: Date.now() - 1000 };

    expect(isSessionValid(validSession)).toBe(true);
    expect(isSessionValid(expiredSession)).toBe(false);
    expect(isSessionValid(null)).toBe(false);

    expect(hasRequiredScopes(validSession, false)).toBe(true);
    expect(hasRequiredScopes(validSession, true)).toBe(false);
    expect(
      hasRequiredScopes(`${DEDICATED_SCOPES.join(' ')} ${PRIMARY_EXTRA_SCOPE}`, true),
    ).toBe(true);
  });

  it('throws typed GoogleAuthError on empty clientId, popup_closed, popup_blocked, and missing_scopes', async () => {
    await expect(requestGoogleSignIn({ clientId: '   ' })).rejects.toMatchObject({
      name: 'GoogleAuthError',
      code: 'no_client_id',
    } satisfies Partial<GoogleAuthError>);

    // popup_closed via error_callback
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: { error_callback?: (e: { type: string }) => void }) => ({
            requestAccessToken: () => cfg.error_callback?.({ type: 'popup_closed' }),
          }),
        },
      },
    };
    await expect(requestGoogleSignIn({ clientId: 'cid-1' })).rejects.toMatchObject({
      code: 'popup_closed',
    });

    // popup_blocked via error_callback
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: { error_callback?: (e: { type: string }) => void }) => ({
            requestAccessToken: () => cfg.error_callback?.({ type: 'popup_failed_to_open' }),
          }),
        },
      },
    };
    await expect(requestGoogleSignIn({ clientId: 'cid-1' })).rejects.toMatchObject({
      code: 'popup_blocked',
    });

    // missing_scopes when user unchecks calendar permissions on granular consent
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          hasGrantedAllScopes: () => false,
          initTokenClient: (cfg: {
            callback: (res: { access_token: string; scope: string }) => void;
          }) => ({
            requestAccessToken: () =>
              cfg.callback({
                access_token: 'tok-partial',
                scope: 'openid email profile',
              }),
          }),
        },
      },
    };
    await expect(requestGoogleSignIn({ clientId: 'cid-1' })).rejects.toMatchObject({
      code: 'missing_scopes',
    });
  });

  it('completes sign-in, populates userinfo, sets 90s expiry skew, and never writes token to localStorage', async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          hasGrantedAllScopes: () => true,
          initTokenClient: (cfg: {
            include_granted_scopes?: boolean;
            scope: string;
            callback: (res: {
              access_token: string;
              expires_in: number;
              scope: string;
            }) => void;
          }) => {
            expect(cfg.include_granted_scopes).toBe(true);
            expect(cfg.scope).toContain(PRIMARY_EXTRA_SCOPE);
            return {
              requestAccessToken: () =>
                cfg.callback({
                  access_token: 'secret-mem-token',
                  expires_in: 3600,
                  scope: `${DEDICATED_SCOPES.join(' ')} ${PRIMARY_EXTRA_SCOPE}`,
                }),
            };
          },
        },
      },
    };

    const { fetchFn } = createMockFetch(() =>
      makeJsonResponse({
        sub: 'google-sub-42',
        email: 'nurse.jane@gmail.com',
        name: 'Jane RN',
        picture: 'https://example.com/jane.png',
      }),
    );

    const session = await requestGoogleSignIn({
      clientId: 'cid-1',
      includePrimaryScope: true,
      prompt: 'select_account',
      fetchFn,
    });

    expect(session).toEqual({
      accessToken: 'secret-mem-token',
      expiresAt: 1_700_000_000_000 + 3_600_000 - 90_000,
      grantedScopes: `${DEDICATED_SCOPES.join(' ')} ${PRIMARY_EXTRA_SCOPE}`,
      user: {
        sub: 'google-sub-42',
        email: 'nurse.jane@gmail.com',
        name: 'Jane RN',
        picture: 'https://example.com/jane.png',
      },
    });
    expect(setItemSpy).not.toHaveBeenCalled();
    nowSpy.mockRestore();
  });

  it('deduplicates loadGisScript calls, recovers cleanly after script error, and revokes session', async () => {
    // 1. Simulate offline/network failure on first attempt
    const firstAttemptA = loadGisScript();
    const firstAttemptB = loadGisScript();
    expect(firstAttemptA).toBe(firstAttemptB);

    const script1 = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_URL}"]`);
    expect(script1).not.toBeNull();
    script1!.onerror?.(new Event('error'));

    await expect(firstAttemptA).rejects.toMatchObject({
      name: 'GoogleAuthError',
      code: 'script_load_failed',
    });

    // 2. Subsequent retry creates a fresh script and succeeds when GIS initializes
    const secondAttempt = loadGisScript();
    const script2 = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_URL}"]`);
    expect(script2).not.toBeNull();

    const revokeSpy = vi.fn((_token: string, done?: () => void) => done?.());
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: vi.fn(),
          revoke: revokeSpy,
        },
      },
    };
    script2!.onload?.(new Event('load'));
    await expect(secondAttempt).resolves.toBeUndefined();

    // 3. Revoke delegates to GIS revoke
    await revokeGoogleSession('tok-to-revoke');
    expect(revokeSpy).toHaveBeenCalledWith('tok-to-revoke', expect.any(Function));
  });
});

