import { describe, expect, it } from 'vitest';
import { createDefaultStoreData, type ScheduleStoreData } from '../../types/schedule';
import {
  MAX_BACKUP_BYTES,
  createPortableBackup,
  parseAndValidateBackupJson,
  serializeBackupJson,
} from '../jsonBackup';

function buildSampleStore(): ScheduleStoreData {
  const store = createDefaultStoreData('th');
  store.settings.weekStartsOn = 1;
  store.settings.sync = {
    googleClientIdOverride: 'secret-client-id.apps.googleusercontent.com',
    targetCalendarMode: 'dedicated',
    dedicatedCalendarId: 'cal_12345@group.calendar.google.com',
    dedicatedCalendarAccount: 'nurse@gmail.com',
    dedicatedCalendarName: 'ตารางเวร ICU',
    eventTagPrefix: '[ICU]',
    syncLeaveEvents: false,
    lastSyncedAt: '2026-12-20T09:00:00.000Z',
  };
  store.days = {
    '2026-12-05': {
      dateKey: '2026-12-05',
      shifts: [
        { id: 'evening', isOT: false },
        { id: 'night', isOT: true },
        { id: 'evening', isOT: true }, // duplicate should merge isOT: true
      ],
      note: '  ICU Bed 3  ',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    '2026-12-06': {
      dateKey: '2026-12-06',
      shifts: [],
      leave: null,
      note: '   ', // empty day should be pruned
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    '2026-12-07': {
      dateKey: '2026-12-07',
      shifts: [],
      leave: 'off',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  };
  return store;
}

describe('jsonBackup', () => {
  describe('createPortableBackup & serializeBackupJson', () => {
    it('strips device/account-local sync fields, prunes empty days, and canonically sorts shifts', () => {
      const store = buildSampleStore();
      const backup = createPortableBackup(store);
      const serialized = serializeBackupJson(store);

      expect(backup.version).toBe(1);
      expect(typeof backup.exportedAt).toBe('string');

      // Device/account-local fields must never leak into backup
      expect(serialized).not.toContain('googleClientIdOverride');
      expect(serialized).not.toContain('secret-client-id');
      expect(serialized).not.toContain('dedicatedCalendarId');
      expect(serialized).not.toContain('cal_12345');
      expect(serialized).not.toContain('dedicatedCalendarAccount');
      expect(serialized).not.toContain('nurse@gmail.com');
      expect(serialized).not.toContain('lastSyncedAt');

      // Portable settings preserved
      expect(backup.settings).toEqual({
        language: 'th',
        weekStartsOn: 1,
        dedicatedCalendarName: 'ตารางเวร ICU',
        eventTagPrefix: '[ICU]',
        syncLeaveEvents: false,
      });

      // Empty day 2026-12-06 pruned
      expect(Object.keys(backup.days)).toEqual(['2026-12-05', '2026-12-07']);

      // Shifts deduplicated and canonically sorted (night -> day -> evening)
      expect(backup.days['2026-12-05'].shifts).toEqual([
        { id: 'night', isOT: true },
        { id: 'evening', isOT: true },
      ]);
      expect(backup.days['2026-12-05'].note).toBe('ICU Bed 3');
      expect(backup.days['2026-12-07'].leave).toBe('off');
    });
  });

  describe('parseAndValidateBackupJson', () => {
    it('round-trips serialized backups with accurate dayCount and shiftCount', () => {
      const json = serializeBackupJson(buildSampleStore());
      const result = parseAndValidateBackupJson(json);

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.dayCount).toBe(2);
      expect(result.shiftCount).toBe(2);
      expect(result.data.settings.language).toBe('th');
      expect(result.data.settings.weekStartsOn).toBe(1);
      expect(result.data.days['2026-12-05'].shifts).toEqual([
        { id: 'night', isOT: true },
        { id: 'evening', isOT: true },
      ]);
    });

    it('rejects oversized payloads exceeding MAX_BACKUP_BYTES (including multi-byte UTF-8)', () => {
      const asciiTooLarge = 'a'.repeat(MAX_BACKUP_BYTES + 1);
      expect(parseAndValidateBackupJson(asciiTooLarge)).toEqual({
        ok: false,
        error: 'too_large',
      });

      // 400,000 Thai chars = 400k UTF-16 code units (< 1M) but 1,200,000 UTF-8 bytes (> 1 MB)
      const thaiTooLarge = `{"version":1,"days":{},"note":"${'ก'.repeat(400_000)}"}`;
      expect(thaiTooLarge.length).toBeLessThan(MAX_BACKUP_BYTES);
      expect(parseAndValidateBackupJson(thaiTooLarge)).toEqual({
        ok: false,
        error: 'too_large',
      });
    });

    it('rejects malformed JSON with invalid_json', () => {
      expect(parseAndValidateBackupJson('{not valid json')).toEqual({
        ok: false,
        error: 'invalid_json',
      });
    });

    it('rejects invalid schema versions, missing days, and impossible calendar dates', () => {
      expect(parseAndValidateBackupJson(JSON.stringify({ version: 2, days: {} }))).toEqual({
        ok: false,
        error: 'invalid_schema',
      });

      expect(parseAndValidateBackupJson(JSON.stringify({ version: 1, days: [] }))).toEqual({
        ok: false,
        error: 'invalid_schema',
      });

      // Invalid leap / calendar date: Feb 30
      const badDatePayload = JSON.stringify({
        version: 1,
        days: {
          '2026-02-30': {
            dateKey: '2026-02-30',
            shifts: [{ id: 'day', isOT: false }],
            updatedAt: '2026-02-01T00:00:00Z',
          },
        },
      });
      expect(parseAndValidateBackupJson(badDatePayload)).toEqual({
        ok: false,
        error: 'invalid_schema',
      });

      // Mismatched inner dateKey
      const mismatchedKey = JSON.stringify({
        version: 1,
        days: {
          '2026-12-01': {
            dateKey: '2026-12-02',
            shifts: [{ id: 'day', isOT: false }],
          },
        },
      });
      expect(parseAndValidateBackupJson(mismatchedKey)).toEqual({
        ok: false,
        error: 'invalid_schema',
      });
    });

    it('blocks prototype pollution attempts in root, days, day objects, and settings', () => {
      const payloads = [
        '{"version":1,"__proto__":{"polluted":true},"days":{}}',
        '{"version":1,"days":{"__proto__":{"shifts":[]}}}',
        '{"version":1,"days":{"constructor":{"shifts":[]}}}',
        '{"version":1,"days":{"prototype":{"shifts":[]}}}',
        '{"version":1,"days":{"2026-12-01":{"shifts":[],"__proto__":{"isAdmin":true}}}}',
        '{"version":1,"days":{},"settings":{"__proto__":{"polluted":true}}}',
      ];

      for (const payload of payloads) {
        const res = parseAndValidateBackupJson(payload);
        expect(res).toEqual({ ok: false, error: 'invalid_schema' });
      }

      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    });

    it('rejects invalid ShiftId, LeaveType, or non-boolean isOT', () => {
      const invalidShift = JSON.stringify({
        version: 1,
        days: {
          '2026-12-10': { shifts: [{ id: 'midnight', isOT: false }] },
        },
      });
      expect(parseAndValidateBackupJson(invalidShift)).toEqual({
        ok: false,
        error: 'invalid_schema',
      });

      const invalidOt = JSON.stringify({
        version: 1,
        days: {
          '2026-12-10': { shifts: [{ id: 'day', isOT: 'yes' }] },
        },
      });
      expect(parseAndValidateBackupJson(invalidOt)).toEqual({
        ok: false,
        error: 'invalid_schema',
      });

      const invalidLeave = JSON.stringify({
        version: 1,
        days: {
          '2026-12-10': { shifts: [], leave: 'sabbatical' },
        },
      });
      expect(parseAndValidateBackupJson(invalidLeave)).toEqual({
        ok: false,
        error: 'invalid_schema',
      });
    });

    it('sanitizes imports: deduplicates/sorts shifts, prunes empty days, defaults optional settings, and strips local sync fields', () => {
      const raw = JSON.stringify({
        version: 1,
        days: {
          '2026-12-12': {
            shifts: [
              { id: 'evening', isOT: false },
              { id: 'day', isOT: false },
              { id: 'night', isOT: true },
              { id: 'day', isOT: true },
            ],
          },
          '2026-12-13': {
            shifts: [],
            leave: null,
            note: '   ',
          },
        },
      });

      const resNoSettings = parseAndValidateBackupJson(raw);
      expect(resNoSettings.ok).toBe(true);
      if (!resNoSettings.ok) return;

      expect(resNoSettings.dayCount).toBe(1);
      expect(resNoSettings.shiftCount).toBe(3);
      expect(resNoSettings.data.days['2026-12-13']).toBeUndefined();
      expect(resNoSettings.data.days['2026-12-12'].shifts).toEqual([
        { id: 'night', isOT: true },
        { id: 'day', isOT: true },
        { id: 'evening', isOT: false },
      ]);
      expect(resNoSettings.data.settings).toEqual({
        language: 'en',
        weekStartsOn: 0,
        dedicatedCalendarName: 'Nurse Schedule',
        eventTagPrefix: '[Nurse]',
        syncLeaveEvents: true,
      });

      // Extra device-local fields inside settings should be silently stripped
      const rawWithExtraSettings = JSON.stringify({
        version: 1,
        days: {
          '2026-12-14': { shifts: [{ id: 'day', isOT: false }] },
        },
        settings: {
          language: 'en',
          weekStartsOn: 1,
          googleClientIdOverride: 'should-not-pass-through',
          dedicatedCalendarId: 'cal-xyz',
          dedicatedCalendarAccount: 'user@example.com',
          lastSyncedAt: '2026-12-01T00:00:00Z',
        },
      });

      const resWithExtra = parseAndValidateBackupJson(rawWithExtraSettings);
      expect(resWithExtra.ok).toBe(true);
      if (!resWithExtra.ok) return;

      const settingsRecord = resWithExtra.data.settings as unknown as Record<string, unknown>;
      expect(settingsRecord.googleClientIdOverride).toBeUndefined();
      expect(settingsRecord.dedicatedCalendarId).toBeUndefined();
      expect(settingsRecord.dedicatedCalendarAccount).toBeUndefined();
      expect(settingsRecord.lastSyncedAt).toBeUndefined();
      expect(resWithExtra.data.settings.weekStartsOn).toBe(1);
    });
  });
});
