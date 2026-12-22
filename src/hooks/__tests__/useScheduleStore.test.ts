import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, type DaySchedule } from '../../types/schedule';
import { useScheduleStore } from '../useScheduleStore';
import { COLOR_SCHEME_STORAGE_KEY, useTheme } from '../useTheme';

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

describe('useScheduleStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sanitizes stored data: enforces canonical shift order, deduplicates, drops invalid keys, and prunes empty days', () => {
    const rawPayload = {
      version: 1,
      days: {
        '2026-12-10': {
          dateKey: '2026-12-10',
          shifts: [
            { id: 'evening', isOT: false },
            { id: 'day', isOT: false },
            { id: 'night', isOT: true },
            { id: 'day', isOT: true }, // duplicate id -> latest wins
            { id: 'invalid', isOT: false },
          ],
          leave: null,
          note: 'ICU',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        '2026-12-11': {
          dateKey: '2026-12-11',
          shifts: [],
          leave: null,
          note: '   ', // empty -> must be pruned
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        '2026-02-30': {
          dateKey: '2026-02-30',
          shifts: [{ id: 'day', isOT: false }],
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        constructor: {
          dateKey: 'constructor',
          shifts: [{ id: 'day', isOT: false }],
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      },
      settings: {
        language: 'th',
        weekStartsOn: 1,
        sync: {
          dedicatedCalendarName: 'My Ward',
          syncLeaveEvents: false,
        },
      },
    };

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rawPayload));

    const { result } = renderHook(() => useScheduleStore());

    expect(Object.keys(result.current.days)).toEqual(['2026-12-10']);
    expect(result.current.days['2026-12-10'].shifts).toEqual([
      { id: 'night', isOT: true },
      { id: 'day', isOT: true },
      { id: 'evening', isOT: false },
    ]);
    expect(result.current.settings.language).toBe('th');
    expect(result.current.settings.weekStartsOn).toBe(1);
    expect(result.current.settings.sync.dedicatedCalendarName).toBe('My Ward');
    expect(result.current.settings.sync.syncLeaveEvents).toBe(false);
    expect(result.current.storageError).toBeNull();
  });

  it('recovers from corrupt JSON and surfaces storageError on QuotaExceededError without crashing', () => {
    window.localStorage.setItem(STORAGE_KEY, '{not-valid-json');
    const { result } = renderHook(() => useScheduleStore());
    expect(result.current.days).toEqual({});
    expect(result.current.storageError).toBeNull();

    const setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      });

    act(() => {
      result.current.toggleShift('2026-12-05', 'day');
    });

    expect(setItemSpy).toHaveBeenCalled();
    expect(result.current.days['2026-12-05'].shifts).toEqual([{ id: 'day', isOT: false }]);
    expect(result.current.storageError).toContain('Quota exceeded');
  });

  it('toggles shifts in canonical order, toggles OT, manages leave/note, and prunes empty days', () => {
    const { result } = renderHook(() => useScheduleStore());

    act(() => {
      result.current.toggleShift('2026-12-15', 'evening');
      result.current.toggleShift('2026-12-15', 'night', true);
    });

    expect(result.current.days['2026-12-15'].shifts).toEqual([
      { id: 'night', isOT: true },
      { id: 'evening', isOT: false },
    ]);

    act(() => {
      result.current.toggleShiftOT('2026-12-15', 'evening');
    });
    expect(result.current.days['2026-12-15'].shifts[1].isOT).toBe(true);

    // Leave coexists with shifts
    act(() => {
      result.current.setDayLeave('2026-12-15', 'off');
      result.current.setDayNote('2026-12-15', 'Swap with Anna ');
    });
    expect(result.current.days['2026-12-15'].leave).toBe('off');
    expect(result.current.days['2026-12-15'].note).toBe('Swap with Anna ');

    // Remove shifts, leave, and note -> day must be pruned
    act(() => {
      result.current.toggleShift('2026-12-15', 'night');
      result.current.toggleShift('2026-12-15', 'evening');
      result.current.setDayLeave('2026-12-15', null);
    });
    // Still exists because of note
    expect(result.current.days['2026-12-15']).toBeDefined();

    act(() => {
      result.current.setDayNote('2026-12-15', '   ');
    });
    // Now completely empty -> pruned
    expect(result.current.days['2026-12-15']).toBeUndefined();
  });

  it('applies paint tools accurately including +OT upgrades, Off toggle, and Eraser preserving notes with Undo', () => {
    const { result } = renderHook(() => useScheduleStore());

    // Inspect does nothing
    let res: { changed: boolean; erased?: boolean } = { changed: false };
    act(() => {
      res = result.current.applyPaintTool('2026-12-20', 'inspect', false);
    });
    expect(res).toEqual({ changed: false });

    // Paint regular Day shift
    act(() => {
      res = result.current.applyPaintTool('2026-12-20', 'day', false);
    });
    expect(res).toEqual({ changed: true });
    expect(result.current.days['2026-12-20'].shifts).toEqual([{ id: 'day', isOT: false }]);

    // Paint Day with +OT modifier -> updates existing Day shift to isOT: true (not removed!)
    act(() => {
      res = result.current.applyPaintTool('2026-12-20', 'day', true);
    });
    expect(res).toEqual({ changed: true });
    expect(result.current.days['2026-12-20'].shifts).toEqual([{ id: 'day', isOT: true }]);

    // Paint Day with +OT again (same isOT) -> removes shift & prunes day
    act(() => {
      res = result.current.applyPaintTool('2026-12-20', 'day', true);
    });
    expect(res).toEqual({ changed: true });
    expect(result.current.days['2026-12-20']).toBeUndefined();

    // Set shift + off + note, then test Off brush toggle & Eraser
    act(() => {
      result.current.applyPaintTool('2026-12-21', 'night', false);
      result.current.applyPaintTool('2026-12-21', 'off', false);
      result.current.setDayNote('2026-12-21', 'Keep this note');
    });
    expect(result.current.days['2026-12-21'].shifts).toEqual([{ id: 'night', isOT: false }]);
    expect(result.current.days['2026-12-21'].leave).toBe('off');

    // Eraser clears shifts & leave, preserves note, and pushes Undo snapshot
    act(() => {
      res = result.current.applyPaintTool('2026-12-21', 'eraser', false);
    });
    expect(res).toEqual({ changed: true, erased: true });
    expect(result.current.days['2026-12-21'].shifts).toEqual([]);
    expect(result.current.days['2026-12-21'].leave).toBeUndefined();
    expect(result.current.days['2026-12-21'].note).toBe('Keep this note');
    expect(result.current.canUndo).toBe(true);

    // Eraser again on note-only day is a no-op
    act(() => {
      res = result.current.applyPaintTool('2026-12-21', 'eraser', false);
    });
    expect(res).toEqual({ changed: false, erased: false });

    // Undo restores shifts and leave
    let undone = false;
    act(() => {
      undone = result.current.undoLastAction();
    });
    expect(undone).toBe(true);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.days['2026-12-21'].shifts).toEqual([{ id: 'night', isOT: false }]);
    expect(result.current.days['2026-12-21'].leave).toBe('off');
    expect(result.current.days['2026-12-21'].note).toBe('Keep this note');
  });

  it('supports clearDay, clearMonth, and resetAllData with Undo recovery', () => {
    const { result } = renderHook(() => useScheduleStore());

    act(() => {
      result.current.toggleShift('2026-11-30', 'day');
      result.current.toggleShift('2026-12-01', 'night');
      result.current.toggleShift('2026-12-02', 'evening');
      result.current.updateSettings({ language: 'th', weekStartsOn: 1 });
    });

    // clearDay + undo
    act(() => {
      result.current.clearDay('2026-12-01');
    });
    expect(result.current.days['2026-12-01']).toBeUndefined();
    expect(result.current.canUndo).toBe(true);

    act(() => {
      expect(result.current.undoLastAction()).toBe(true);
    });
    expect(result.current.days['2026-12-01']).toBeDefined();

    // clearMonth removes only December days
    let clearedCount = 0;
    act(() => {
      clearedCount = result.current.clearMonth(2026, 12);
    });
    expect(clearedCount).toBe(2);
    expect(result.current.days['2026-12-01']).toBeUndefined();
    expect(result.current.days['2026-12-02']).toBeUndefined();
    expect(result.current.days['2026-11-30']).toBeDefined();

    // Undo restores December days
    act(() => {
      expect(result.current.undoLastAction()).toBe(true);
    });
    expect(Object.keys(result.current.days).sort()).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);

    // resetAllData clears all days but preserves settings, and can undo
    act(() => {
      result.current.resetAllData();
    });
    expect(result.current.days).toEqual({});
    expect(result.current.settings.language).toBe('th');
    expect(result.current.settings.weekStartsOn).toBe(1);

    act(() => {
      expect(result.current.undoLastAction()).toBe(true);
    });
    expect(Object.keys(result.current.days)).toHaveLength(3);
  });

  it('imports days in merge/replace modes and strictly scopes restoreMonthDays replace to target month', () => {
    const { result } = renderHook(() => useScheduleStore());

    act(() => {
      result.current.toggleShift('2026-11-15', 'day');
      result.current.toggleShift('2026-12-01', 'day');
      result.current.toggleShift('2026-12-05', 'night');
      result.current.toggleShift('2027-01-03', 'evening');
    });

    // restoreMonthDays('replace') for Dec 2026 MUST NOT wipe Nov 2026 or Jan 2027
    // and must ignore out-of-month incoming keys.
    let restored = 0;
    act(() => {
      restored = result.current.restoreMonthDays(
        2026,
        12,
        {
          '2026-12-10': makeDay('2026-12-10', [{ id: 'evening', isOT: true }]),
          '2026-11-01': makeDay('2026-11-01', [{ id: 'night', isOT: false }]), // out of target month
        },
        'replace',
      );
    });

    expect(restored).toBe(1);
    expect(Object.keys(result.current.days).sort()).toEqual([
      '2026-11-15',
      '2026-12-10',
      '2027-01-03',
    ]);
    expect(result.current.days['2026-12-01']).toBeUndefined();
    expect(result.current.days['2026-12-05']).toBeUndefined();

    // Undo restoreMonthDays
    act(() => {
      expect(result.current.undoLastAction()).toBe(true);
    });
    expect(result.current.days['2026-12-01']).toBeDefined();
    expect(result.current.days['2026-12-05']).toBeDefined();

    // importDays('merge') combines shifts on overlapping dates & prunes empty incoming entries
    let imported = 0;
    act(() => {
      imported = result.current.importDays(
        {
          '2026-12-01': makeDay('2026-12-01', [{ id: 'evening', isOT: true }], null, 'Merged note'),
          '2026-12-25': makeDay('2026-12-25', [], null, ''), // empty -> pruned
        },
        'merge',
      );
    });
    expect(imported).toBe(1);
    expect(result.current.days['2026-12-01'].shifts).toEqual([
      { id: 'day', isOT: false },
      { id: 'evening', isOT: true },
    ]);
    expect(result.current.days['2026-12-01'].note).toBe('Merged note');
    expect(result.current.days['2026-12-25']).toBeUndefined();

    // importDays('replace') replaces all months
    act(() => {
      imported = result.current.importDays(
        {
          '2026-12-31': makeDay('2026-12-31', [{ id: 'night', isOT: false }]),
        },
        'replace',
      );
    });
    expect(imported).toBe(1);
    expect(Object.keys(result.current.days)).toEqual(['2026-12-31']);
  });

  it('syncs across tabs on storage events including key === null clear events', () => {
    const { result } = renderHook(() => useScheduleStore());

    act(() => {
      result.current.toggleShift('2026-12-01', 'day');
    });
    expect(result.current.days['2026-12-01']).toBeDefined();

    // Another tab writes updated schedule
    const remoteStore = {
      version: 1,
      days: {
        '2026-12-22': makeDay('2026-12-22', [{ id: 'evening', isOT: true }]),
      },
      settings: {
        language: 'th',
        weekStartsOn: 1,
        sync: { dedicatedCalendarName: 'Ward 2' },
      },
    };

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_KEY,
          newValue: JSON.stringify(remoteStore),
        }),
      );
    });

    expect(Object.keys(result.current.days)).toEqual(['2026-12-22']);
    expect(result.current.settings.language).toBe('th');
    expect(result.current.settings.sync.dedicatedCalendarName).toBe('Ward 2');

    // Another tab runs localStorage.clear() -> e.key === null
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }));
    });
    expect(result.current.days).toEqual({});
  });

  it('updates sync settings partially without losing existing fields', () => {
    const { result } = renderHook(() => useScheduleStore());

    act(() => {
      result.current.updateSyncSettings({
        dedicatedCalendarId: 'cal-123',
        dedicatedCalendarAccount: 'nurse@example.com',
        syncLeaveEvents: false,
      });
    });

    expect(result.current.settings.sync.dedicatedCalendarId).toBe('cal-123');
    expect(result.current.settings.sync.dedicatedCalendarAccount).toBe('nurse@example.com');
    expect(result.current.settings.sync.syncLeaveEvents).toBe(false);
    expect(result.current.settings.sync.dedicatedCalendarName).toBe('Nurse Schedule');
  });
});

describe('useTheme (Modern Web Guidance dark-mode-toggle)', () => {
  let darkMatches = false;
  let listeners: Array<(e: MediaQueryListEvent) => void> = [];

  beforeEach(() => {
    window.localStorage.clear();
    document.head.innerHTML = '<meta name="color-scheme" content="light dark" />';
    darkMatches = false;
    listeners = [];

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string): MediaQueryList => ({
        get matches() {
          return darkMatches;
        },
        media: query,
        onchange: null,
        addListener: (cb) => {
          listeners.push(cb as (e: MediaQueryListEvent) => void);
        },
        removeListener: (cb) => {
          listeners = listeners.filter((l) => l !== cb);
        },
        addEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === 'function') {
            listeners.push(cb as (e: MediaQueryListEvent) => void);
          }
        },
        removeEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
          listeners = listeners.filter((l) => l !== cb);
        },
        dispatchEvent: () => true,
      }),
    });
  });

  function emitOsDarkChange(isDark: boolean) {
    darkMatches = isDark;
    const event = { matches: isDark, media: '(prefers-color-scheme: dark)' } as MediaQueryListEvent;
    for (const listener of listeners) {
      listener(event);
    }
  }

  it('defaults to system, persists overrides, reverts on toggle back to OS, and never retroactively deletes stored overrides on OS change', () => {
    const { result } = renderHook(() => useTheme());
    const getMetaContent = () =>
      document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content;

    expect(result.current.theme).toBe('system');
    expect(result.current.systemTheme).toBe('light');
    expect(result.current.resolvedTheme).toBe('light');
    expect(getMetaContent()).toBe('light dark');
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBeNull();

    // 1. OS is light -> toggle stores 'dark'
    act(() => {
      result.current.toggleTheme();
    });
    expect(result.current.theme).toBe('dark');
    expect(result.current.resolvedTheme).toBe('dark');
    expect(getMetaContent()).toBe('dark');
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe('dark');

    // 2. OS switches to dark -> stored 'dark' MUST remain pinned (never retroactively deleted!)
    act(() => {
      emitOsDarkChange(true);
    });
    expect(result.current.systemTheme).toBe('dark');
    expect(result.current.theme).toBe('dark');
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe('dark');

    // 3. OS switches back to light -> site stays dark
    act(() => {
      emitOsDarkChange(false);
    });
    expect(result.current.systemTheme).toBe('light');
    expect(result.current.theme).toBe('dark');
    expect(result.current.resolvedTheme).toBe('dark');

    // 4. User toggles -> target is 'light', which matches OS -> removes override & returns to 'system'
    act(() => {
      result.current.toggleTheme();
    });
    expect(result.current.theme).toBe('system');
    expect(result.current.resolvedTheme).toBe('light');
    expect(getMetaContent()).toBe('light dark');
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBeNull();
  });

  it('syncs theme across tabs on storage events including key === null', () => {
    const { result } = renderHook(() => useTheme());
    const getMetaContent = () =>
      document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content;

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: COLOR_SCHEME_STORAGE_KEY, newValue: 'dark' }),
      );
    });
    expect(result.current.theme).toBe('dark');
    expect(getMetaContent()).toBe('dark');

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }));
    });
    expect(result.current.theme).toBe('system');
    expect(getMetaContent()).toBe('light dark');
  });
});
