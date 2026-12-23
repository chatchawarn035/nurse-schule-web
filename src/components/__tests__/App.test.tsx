import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../App';
import { COLOR_SCHEME_STORAGE_KEY } from '../../hooks/useTheme';
import { formatFullDate, formatMonthYear } from '../../i18n/translations';
import { STORAGE_KEY } from '../../types/schedule';
import {
  Temporal,
  formatYearMonthKey,
  getTodayDateKey,
  parseDateKey,
} from '../../utils/temporal';

function getCurrentMonthContext() {
  const todayKey = getTodayDateKey();
  const today = parseDateKey(todayKey);
  const yearMonth = formatYearMonthKey(today.year, today.month);
  const nextYm = Temporal.PlainYearMonth.from({
    year: today.year,
    month: today.month,
    calendar: 'iso8601',
  }).add({ months: 1 });

  return {
    todayKey,
    year: today.year,
    month: today.month,
    yearMonth,
    nextYear: nextYm.year,
    nextMonth: nextYm.month,
    nextYearMonth: formatYearMonthKey(nextYm.year, nextYm.month),
    dateKey: (day: number) => `${yearMonth}-${String(day).padStart(2, '0')}`,
    nextMonthDateKey: (day: number) =>
      `${formatYearMonthKey(nextYm.year, nextYm.month)}-${String(day).padStart(2, '0')}`,
  };
}

function getCalendarSection() {
  return screen.getByRole('region', {
    name: /monthly shift calendar|ปฏิทินตารางเวรประจำเดือน/i,
  });
}

function getSummarySection() {
  return screen.getByRole('region', {
    name: /monthly shift summary|สรุปเวรประจำเดือน/i,
  });
}

function getDayCell(dateKey: string): HTMLButtonElement {
  const calendar = getCalendarSection();
  const button = calendar.querySelector<HTMLButtonElement>(`button[data-date="${dateKey}"]`);
  if (!button) {
    throw new Error(`Calendar cell not found for dateKey=${dateKey}`);
  }
  return button;
}

function getSummaryPillText(pill: 'night' | 'day' | 'evening' | 'ot' | 'leave'): string {
  const summary = getSummarySection();
  const el = summary.querySelector<HTMLElement>(`[data-shift-pill="${pill}"]`);
  if (!el) {
    throw new Error(`Summary pill not found: ${pill}`);
  }
  return el.textContent ?? '';
}

function getWeekdayHeaderTexts(): string[] {
  const calendar = getCalendarSection();
  const headerRow = calendar.firstElementChild;
  if (!headerRow) return [];
  return Array.from(headerRow.children).map((el) => (el.textContent ?? '').trim());
}

function createJsonFile(content: string, filename = 'backup.json'): File {
  const file = new File([content], filename, { type: 'application/json' });
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', {
      value: () => Promise.resolve(content),
    });
  }
  return file;
}

describe('App integration flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = 'en';
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.remove();
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('persists shifts and Monthly Summary totals in localStorage across unmount and remount', async () => {
    const user = userEvent.setup();
    const ctx = getCurrentMonthContext();
    const day5 = ctx.dateKey(5);
    const day6 = ctx.dateKey(6);

    const { unmount } = render(<App />);

    const toolbar = screen.getByRole('toolbar', { name: /quick paint tools/i });
    await user.click(within(toolbar).getByRole('button', { name: /night/i }));
    await user.click(getDayCell(day5));

    await user.click(within(toolbar).getByRole('button', { name: /day/i }));
    await user.click(within(toolbar).getByRole('button', { name: /\+OT/i }));
    await user.click(getDayCell(day6));

    expect(getSummaryPillText('night')).toContain('1');
    expect(getSummaryPillText('day')).toContain('1');
    expect(getSummaryPillText('ot')).toContain('1');
    expect(getSummarySection()).toHaveTextContent('16h');

    const rawStored = window.localStorage.getItem(STORAGE_KEY);
    expect(rawStored).not.toBeNull();
    expect(rawStored).toContain(day5);
    expect(rawStored).toContain(day6);

    unmount();

    render(<App />);

    expect(getSummaryPillText('night')).toContain('1');
    expect(getSummaryPillText('day')).toContain('1');
    expect(getSummaryPillText('ot')).toContain('1');
    expect(getSummarySection()).toHaveTextContent('16h');
    expect(getDayCell(day5)).toHaveAttribute('aria-label', expect.stringContaining('Night Shift'));
    expect(getDayCell(day6)).toHaveAttribute('aria-label', expect.stringContaining('Day Shift'));
    expect(getDayCell(day6)).toHaveAttribute('aria-label', expect.stringContaining('Overtime (OT)'));
  });

  it('supports Quick Paint with +OT modifier, Eraser preserving notes, and 1-tap Undo from toast', async () => {
    const user = userEvent.setup();
    const ctx = getCurrentMonthContext();
    const day10 = ctx.dateKey(10);
    const day11 = ctx.dateKey(11);

    render(<App />);

    const toolbar = screen.getByRole('toolbar', { name: /quick paint tools/i });
    const dayBrush = within(toolbar).getByRole('button', { name: /day/i });
    const otToggle = within(toolbar).getByRole('button', { name: /\+OT/i });

    await user.click(dayBrush);
    expect(dayBrush).toHaveAttribute('aria-pressed', 'true');

    await user.click(otToggle);
    expect(otToggle).toHaveAttribute('aria-pressed', 'true');

    await user.click(getDayCell(day10));
    await user.click(getDayCell(day11));

    expect(getSummaryPillText('day')).toContain('2');
    expect(getSummaryPillText('ot')).toContain('2');
    expect(getSummarySection()).toHaveTextContent('16h');

    // Switch back to Inspect mode and add a written note on day10
    await user.click(within(toolbar).getByRole('button', { name: /inspect/i }));
    await user.click(getDayCell(day10));

    const detailDialog = screen.getByRole('dialog', {
      name: formatFullDate(day10, 'en'),
    });
    const noteField = within(detailDialog).getByLabelText(/^note$/i);
    await user.type(noteField, 'ICU handover note');
    await user.click(within(detailDialog).getByRole('button', { name: /^done$/i }));

    expect(getDayCell(day10)).toHaveTextContent('ICU handover note');
    expect(getDayCell(day10)).toHaveAttribute('aria-label', expect.stringContaining('Has note'));

    // Switch to Eraser and erase day10 -> shift clears, written note stays
    const eraserBrush = within(toolbar).getByRole('button', { name: /eraser/i });
    await user.click(eraserBrush);
    expect(eraserBrush).toHaveAttribute('aria-pressed', 'true');

    await user.click(getDayCell(day10));

    expect(getSummaryPillText('day')).toContain('1');
    expect(getSummaryPillText('ot')).toContain('1');
    expect(getSummarySection()).toHaveTextContent('8h');
    expect(getDayCell(day10)).not.toHaveAttribute('aria-label', expect.stringContaining('Day Shift'));
    expect(getDayCell(day10)).toHaveTextContent('ICU handover note');

    // Click Undo inside the erase toast to restore the erased shift
    const eraseToast = screen.getByText(/shifts & leave erased \(note kept\)/i).closest('[role="status"]');
    expect(eraseToast).not.toBeNull();
    await user.click(within(eraseToast as HTMLElement).getByRole('button', { name: /undo/i }));

    expect(getSummaryPillText('day')).toContain('2');
    expect(getSummaryPillText('ot')).toContain('2');
    expect(getSummarySection()).toHaveTextContent('16h');
    expect(getDayCell(day10)).toHaveAttribute('aria-label', expect.stringContaining('Day Shift'));
    expect(getDayCell(day10)).toHaveAttribute('aria-label', expect.stringContaining('Overtime (OT)'));
    expect(getDayCell(day10)).toHaveTextContent('ICU handover note');
  });

  it('edits multi-shift, OT, Leave, and Note in Day Detail Sheet and navigates Prev/Next day', async () => {
    const user = userEvent.setup();
    const ctx = getCurrentMonthContext();
    const day12 = ctx.dateKey(12);
    const day13 = ctx.dateKey(13);

    render(<App />);

    await user.click(getDayCell(day12));

    const dialog = screen.getByRole('dialog', {
      name: formatFullDate(day12, 'en'),
    });

    // Toggle Night (00:00-08:00) + Day (08:00-16:00)
    const nightBtn = within(dialog).getByRole('button', { name: /night shift/i });
    const dayBtn = within(dialog).getByRole('button', { name: /^day shift/i });
    await user.click(nightBtn);
    await user.click(dayBtn);

    expect(nightBtn).toHaveAttribute('aria-pressed', 'true');
    expect(dayBtn).toHaveAttribute('aria-pressed', 'true');

    // Toggle OT on Day shift
    const dayOtBtn = within(dialog).getByRole('button', { name: /day shift — mark as ot/i });
    await user.click(dayOtBtn);
    expect(dayOtBtn).toHaveAttribute('aria-pressed', 'true');

    // Select Leave (Vacation)
    const vacationBtn = within(dialog).getByRole('button', { name: /^vacation$/i });
    await user.click(vacationBtn);
    expect(vacationBtn).toHaveAttribute('aria-pressed', 'true');

    // Enter a written note
    const noteField = within(dialog).getByLabelText(/^note$/i);
    await user.type(noteField, 'Ward 4B double shift');

    // Navigate to Next Day (day13) and verify title updates
    await user.click(within(dialog).getByRole('button', { name: /next day/i }));
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent(
      formatFullDate(day13, 'en'),
    );

    // Navigate back with Previous Day and verify day12 state persisted, then go Next Day again
    await user.click(within(dialog).getByRole('button', { name: /previous day/i }));
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent(
      formatFullDate(day12, 'en'),
    );
    expect(within(dialog).getByLabelText(/^note$/i)).toHaveValue('Ward 4B double shift');

    await user.click(within(dialog).getByRole('button', { name: /next day/i }));
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent(
      formatFullDate(day13, 'en'),
    );

    // Close dialog
    await user.click(within(dialog).getByRole('button', { name: /^done$/i }));
    expect(screen.queryByRole('dialog')).toBeNull();

    // Verify calendar cell and Monthly Summary reflect all changes on day12
    const day12Cell = getDayCell(day12);
    expect(day12Cell).toHaveAttribute('aria-label', expect.stringContaining('Night Shift'));
    expect(day12Cell).toHaveAttribute('aria-label', expect.stringContaining('Day Shift'));
    expect(day12Cell).toHaveAttribute('aria-label', expect.stringContaining('Overtime (OT)'));
    expect(day12Cell).toHaveAttribute('aria-label', expect.stringContaining('Vacation'));
    expect(day12Cell).toHaveTextContent('Ward 4B double shift');

    expect(getSummaryPillText('night')).toContain('1');
    expect(getSummaryPillText('day')).toContain('1');
    expect(getSummaryPillText('evening')).toContain('0');
    expect(getSummaryPillText('ot')).toContain('1');
    expect(getSummaryPillText('leave')).toContain('1');
    expect(getSummarySection()).toHaveTextContent('16h');
  });

  it('switches cleanly between English and Thai with Buddhist Era year and Thai shift badges', async () => {
    const user = userEvent.setup();
    const ctx = getCurrentMonthContext();
    const day14 = ctx.dateKey(14);

    render(<App />);

    // Add all three shifts on day14 so Night/Day/Evening badges are all rendered
    await user.click(getDayCell(day14));
    const dialog = screen.getByRole('dialog', { name: formatFullDate(day14, 'en') });
    await user.click(within(dialog).getByRole('button', { name: /night shift/i }));
    await user.click(within(dialog).getByRole('button', { name: /^day shift/i }));
    await user.click(within(dialog).getByRole('button', { name: /evening shift/i }));
    await user.click(within(dialog).getByRole('button', { name: /^done$/i }));

    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      formatMonthYear(ctx.year, ctx.month, 'en'),
    );

    // Switch to Thai
    const langGroup = screen.getByRole('group', { name: /switch language/i });
    await user.click(within(langGroup).getByRole('button', { name: 'ไทย' }));

    expect(document.documentElement.lang).toBe('th');
    const thaiMonthHeading = formatMonthYear(ctx.year, ctx.month, 'th');
    const buddhistYear = String(ctx.year + 543);
    expect(thaiMonthHeading).toContain(buddhistYear);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(thaiMonthHeading);

    const day14CellTh = getDayCell(day14);
    expect(day14CellTh).toHaveTextContent('ด');
    expect(day14CellTh).toHaveTextContent('ช');
    expect(day14CellTh).toHaveTextContent('บ');

    // Switch back to English
    const langGroupTh = screen.getByRole('group', { name: /เปลี่ยนภาษา/i });
    await user.click(within(langGroupTh).getByRole('button', { name: 'EN' }));

    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      formatMonthYear(ctx.year, ctx.month, 'en'),
    );
    const day14CellEn = getDayCell(day14);
    expect(day14CellEn).toHaveTextContent('Night');
    expect(day14CellEn).toHaveTextContent('Day');
    expect(day14CellEn).toHaveTextContent('Evening');
  });

  it('navigates calendar cells with roving tabindex using ArrowRight, ArrowDown, and PageDown', async () => {
    const user = userEvent.setup();
    const ctx = getCurrentMonthContext();
    const day10 = ctx.dateKey(10);
    const day11 = ctx.dateKey(11);
    const day18 = ctx.dateKey(18);
    const nextMonthDay18 = ctx.nextMonthDateKey(18);

    render(<App />);

    const cell10 = getDayCell(day10);
    act(() => {
      cell10.focus();
    });
    expect(cell10).toHaveFocus();
    expect(cell10).toHaveAttribute('tabindex', '0');

    await user.keyboard('{ArrowRight}');
    const cell11 = getDayCell(day11);
    expect(cell11).toHaveFocus();
    expect(cell11).toHaveAttribute('tabindex', '0');
    expect(cell10).toHaveAttribute('tabindex', '-1');

    await user.keyboard('{ArrowDown}');
    const cell18 = getDayCell(day18);
    expect(cell18).toHaveFocus();
    expect(cell18).toHaveAttribute('tabindex', '0');
    expect(cell11).toHaveAttribute('tabindex', '-1');

    await user.keyboard('{PageDown}');

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      formatMonthYear(ctx.nextYear, ctx.nextMonth, 'en'),
    );
    await waitFor(() => {
      expect(getDayCell(nextMonthDay18)).toHaveFocus();
    });
    expect(getDayCell(nextMonthDay18)).toHaveAttribute('tabindex', '0');
  });

  it('exports .ics and JSON backups, validates invalid JSON, and imports valid JSON via Merge and Replace', async () => {
    const user = userEvent.setup();
    const ctx = getCurrentMonthContext();
    const day5 = ctx.dateKey(5);
    const day8 = ctx.dateKey(8);
    const day9 = ctx.dateKey(9);
    const day20 = ctx.dateKey(20);

    const createdBlobs: Blob[] = [];
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation((obj: Blob | MediaSource) => {
        if (obj instanceof Blob) {
          createdBlobs.push(obj);
        }
        return `blob:mock-${createdBlobs.length}`;
      });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    render(<App />);

    // Add initial Night shift on day5
    const toolbar = screen.getByRole('toolbar', { name: /quick paint tools/i });
    await user.click(within(toolbar).getByRole('button', { name: /night/i }));
    await user.click(getDayCell(day5));
    expect(getSummaryPillText('night')).toContain('1');

    // Open Export dialog
    await user.click(screen.getByRole('button', { name: /^export$/i }));
    const exportDialog = screen.getByRole('dialog', { name: /export & backup/i });

    // Wait for initial PNG preview generation effect to settle cleanly
    await waitFor(() => {
      expect(
        within(exportDialog).getByRole('button', { name: /save \/ share png/i }),
      ).toBeEnabled();
    });

    // Verify .ics buttons exist and work without throwing
    const icsMonthBtn = within(exportDialog).getByRole('button', {
      name: /download month \(\.ics\)/i,
    });
    const icsAllBtn = within(exportDialog).getByRole('button', {
      name: /download all \(\.ics\)/i,
    });
    expect(icsMonthBtn).toBeInTheDocument();
    expect(icsAllBtn).toBeInTheDocument();

    await user.click(icsMonthBtn);
    await user.click(icsAllBtn);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(2);
    expect(anchorClickSpy).toHaveBeenCalledTimes(2);
    expect(createdBlobs[0]?.type).toContain('text/calendar');

    // Export JSON backup
    const exportJsonBtn = within(exportDialog).getByRole('button', {
      name: /export json backup/i,
    });
    await user.click(exportJsonBtn);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(3);
    expect(anchorClickSpy).toHaveBeenCalledTimes(3);
    expect(createdBlobs[2]?.type).toContain('application/json');

    const fileInput = exportDialog.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();

    // Import invalid JSON -> error message shown
    const invalidFile = createJsonFile('{ not valid json', 'broken.json');
    fireEvent.change(fileInput as HTMLInputElement, {
      target: { files: [invalidFile] },
    });

    await waitFor(() => {
      expect(within(exportDialog).getByRole('alert')).toHaveTextContent(
        /file is not valid json/i,
      );
    });

    // Import valid JSON backup -> Merge mode
    const mergeBackupPayload = JSON.stringify({
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      days: {
        [day8]: {
          dateKey: day8,
          shifts: [{ id: 'day', isOT: true }],
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        [day9]: {
          dateKey: day9,
          shifts: [{ id: 'evening', isOT: false }],
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      },
      settings: {
        language: 'en',
        weekStartsOn: 0,
        dedicatedCalendarName: 'Nurse Schedule',
        eventTagPrefix: '[Nurse]',
        syncLeaveEvents: true,
      },
    });

    fireEvent.change(fileInput as HTMLInputElement, {
      target: { files: [createJsonFile(mergeBackupPayload, 'merge.json')] },
    });

    await waitFor(() => {
      expect(
        within(exportDialog).getByText(/ready to import 2 day\(s\) with 2 shift\(s\)/i, {
          selector: 'p',
        }),
      ).toBeInTheDocument();
    });

    await user.click(within(exportDialog).getByRole('button', { name: /^merge$/i }));

    expect(getSummaryPillText('night')).toContain('1');
    expect(getSummaryPillText('day')).toContain('1');
    expect(getSummaryPillText('evening')).toContain('1');
    expect(getSummaryPillText('ot')).toContain('1');
    expect(getSummarySection()).toHaveTextContent('24h');

    // Import another valid JSON backup -> Replace All mode
    const replaceBackupPayload = JSON.stringify({
      version: 1,
      exportedAt: '2026-12-02T00:00:00.000Z',
      days: {
        [day20]: {
          dateKey: day20,
          shifts: [{ id: 'evening', isOT: false }],
          updatedAt: '2026-12-02T00:00:00.000Z',
        },
      },
      settings: {
        language: 'en',
        weekStartsOn: 0,
        dedicatedCalendarName: 'Nurse Schedule',
        eventTagPrefix: '[Nurse]',
        syncLeaveEvents: true,
      },
    });

    fireEvent.change(fileInput as HTMLInputElement, {
      target: { files: [createJsonFile(replaceBackupPayload, 'replace.json')] },
    });

    await waitFor(() => {
      expect(
        within(exportDialog).getByText(/ready to import 1 day\(s\) with 1 shift\(s\)/i, {
          selector: 'p',
        }),
      ).toBeInTheDocument();
    });

    await user.click(within(exportDialog).getByRole('button', { name: /replace all/i }));

    expect(getSummaryPillText('night')).toContain('0');
    expect(getSummaryPillText('day')).toContain('0');
    expect(getSummaryPillText('evening')).toContain('1');
    expect(getSummaryPillText('ot')).toContain('0');
    expect(getSummarySection()).toHaveTextContent('8h');
  });

  it('guides Google Sync Client ID setup, transitions to Sign-In state, and links .ics fallback to Export dialog', async () => {
    const user = userEvent.setup();

    render(<App />);

    await user.click(screen.getByRole('button', { name: /^sync$/i }));
    const syncDialog = screen.getByRole('dialog', { name: /google calendar sync/i });

    // State A: Unconfigured Client ID setup guide
    expect(
      within(syncDialog).getByText(/how to set up a google oauth client id/i),
    ).toBeInTheDocument();
    expect(within(syncDialog).getByText(/test users/i)).toBeInTheDocument();

    // Enter & save a Client ID override
    const clientIdInput = within(syncDialog).getByLabelText(/google oauth client id/i);
    await user.type(clientIdInput, '1234567890-testclient.apps.googleusercontent.com');
    await user.click(within(syncDialog).getByRole('button', { name: /save client id/i }));

    // State B: Transitions to Sign-In state
    expect(
      within(syncDialog).queryByText(/how to set up a google oauth client id/i),
    ).not.toBeInTheDocument();
    expect(
      within(syncDialog).getByRole('button', { name: /sign in with google/i }),
    ).toBeInTheDocument();

    const stored = window.localStorage.getItem(STORAGE_KEY);
    expect(stored).toContain('1234567890-testclient.apps.googleusercontent.com');

    // Click .ics fallback link -> closes Sync dialog and opens Export dialog
    await user.click(within(syncDialog).getByRole('button', { name: /download month \(\.ics\)/i }));

    const exportDialog = screen.getByRole('dialog', { name: /export & backup/i });
    expect(exportDialog).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /google calendar sync/i })).toBeNull();

    await waitFor(() => {
      expect(
        within(exportDialog).getByRole('button', { name: /save \/ share png/i }),
      ).toBeEnabled();
    });
  });

  it('updates theme meta tag, switches week start to Monday, and confirms/undoes Danger Zone Clear Current Month', async () => {
    const user = userEvent.setup();
    const ctx = getCurrentMonthContext();
    const day10 = ctx.dateKey(10);
    const day11 = ctx.dateKey(11);

    render(<App />);

    // Seed two shifts in the current month so Clear Current Month has data to clear
    const toolbar = screen.getByRole('toolbar', { name: /quick paint tools/i });
    await user.click(within(toolbar).getByRole('button', { name: /day/i }));
    await user.click(getDayCell(day10));
    await user.click(within(toolbar).getByRole('button', { name: /evening/i }));
    await user.click(getDayCell(day11));
    await user.click(within(toolbar).getByRole('button', { name: /inspect/i }));

    expect(getSummarySection()).toHaveTextContent('16h');
    expect(getWeekdayHeaderTexts()[0]).toBe('Sun');

    // Open Settings dialog
    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    const settingsDialog = screen.getByRole('dialog', { name: /^settings$/i });

    // Switch Theme to Dark and Light, verifying <meta name="color-scheme">
    const darkBtn = within(settingsDialog).getByRole('button', { name: /^dark$/i });
    const lightBtn = within(settingsDialog).getByRole('button', { name: /^light$/i });

    await user.click(darkBtn);
    expect(darkBtn).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe('dark');

    await user.click(lightBtn);
    expect(lightBtn).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute('content', 'light');
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe('light');

    // Switch Week Start to Monday -> weekday header starts with Mon
    const mondayBtn = within(settingsDialog).getByRole('button', { name: /^monday$/i });
    await user.click(mondayBtn);
    expect(mondayBtn).toHaveAttribute('aria-pressed', 'true');

    const headersAfterMon = getWeekdayHeaderTexts();
    expect(headersAfterMon[0]).toBe('Mon');
    expect(headersAfterMon[6]).toBe('Sun');

    // Danger Zone two-step Clear Current Month: test Cancel first
    await user.click(within(settingsDialog).getByRole('button', { name: /clear current month/i }));

    const cancelBtn = within(settingsDialog).getByRole('button', { name: /^cancel$/i });
    expect(cancelBtn).toHaveFocus();
    await user.click(cancelBtn);

    // Month was NOT cleared after Cancel
    expect(getSummarySection()).toHaveTextContent('16h');

    // Two-step Clear Current Month: now Confirm
    await user.click(within(settingsDialog).getByRole('button', { name: /clear current month/i }));
    await user.click(within(settingsDialog).getByRole('button', { name: /^confirm$/i }));

    expect(getSummaryPillText('day')).toContain('0');
    expect(getSummaryPillText('evening')).toContain('0');
    expect(getSummarySection()).toHaveTextContent('0h');

    // Close Settings dialog so the undoable toast is visible outside inert modal state
    await user.click(within(settingsDialog).getByRole('button', { name: /^close$/i }));
    expect(screen.queryByRole('dialog')).toBeNull();

    const clearedToast = screen
      .getByText(/cleared 2 day\(s\) in this month/i)
      .closest('[role="status"]');
    expect(clearedToast).not.toBeNull();

    await user.click(within(clearedToast as HTMLElement).getByRole('button', { name: /undo/i }));

    // Cleared shifts are restored
    expect(getSummaryPillText('day')).toContain('1');
    expect(getSummaryPillText('evening')).toContain('1');
    expect(getSummarySection()).toHaveTextContent('16h');
  });

  it('renders in-cell note previews and Notes This Month chronologically, opens Day Detail on row click, and localizes to Thai', async () => {
    const user = userEvent.setup();
    const ctx = getCurrentMonthContext();
    const day5 = ctx.dateKey(5);
    const day18 = ctx.dateKey(18);

    render(<App />);

    // No notes yet -> Notes This Month section is not rendered
    expect(
      screen.queryByRole('region', { name: /notes this month|บันทึกประจำเดือนนี้/i }),
    ).toBeNull();

    // Add a note-only entry on day18 first (later date) to verify chronological sorting
    await user.click(getDayCell(day18));
    const day18Dialog = screen.getByRole('dialog', {
      name: formatFullDate(day18, 'en'),
    });
    await user.type(within(day18Dialog).getByLabelText(/^note$/i), 'CPR training room 2');
    await user.click(within(day18Dialog).getByRole('button', { name: /^done$/i }));

    // Add a shift + note entry on day5 (earlier date)
    await user.click(getDayCell(day5));
    const day5Dialog = screen.getByRole('dialog', {
      name: formatFullDate(day5, 'en'),
    });
    await user.click(within(day5Dialog).getByRole('button', { name: /night shift/i }));
    await user.type(within(day5Dialog).getByLabelText(/^note$/i), 'ICU ward handover');
    await user.click(within(day5Dialog).getByRole('button', { name: /^done$/i }));

    // Verify in-cell note previews are rendered inside both calendar cells
    const day5Preview = getDayCell(day5).querySelector('[data-note-preview]');
    const day18Preview = getDayCell(day18).querySelector('[data-note-preview]');
    expect(day5Preview).not.toBeNull();
    expect(day5Preview).toHaveTextContent('ICU ward handover');
    expect(day18Preview).not.toBeNull();
    expect(day18Preview).toHaveTextContent('CPR training room 2');

    // Verify Notes This Month section renders both entries in chronological order (day5 then day18)
    const notesSection = screen.getByRole('region', { name: /notes this month/i });
    const noteRows = Array.from(
      notesSection.querySelectorAll<HTMLButtonElement>('button[data-note-row]'),
    );
    expect(noteRows).toHaveLength(2);
    expect(noteRows[0]).toHaveAttribute('data-note-row', day5);
    expect(noteRows[0]).toHaveTextContent('ICU ward handover');
    expect(noteRows[1]).toHaveAttribute('data-note-row', day18);
    expect(noteRows[1]).toHaveTextContent('CPR training room 2');

    // Clicking a row in Notes This Month opens the Day Detail dialog for that exact date
    await user.click(noteRows[1]);
    const openedDialog = screen.getByRole('dialog', {
      name: formatFullDate(day18, 'en'),
    });
    expect(within(openedDialog).getByLabelText(/^note$/i)).toHaveValue('CPR training room 2');
    await user.click(within(openedDialog).getByRole('button', { name: /^done$/i }));
    expect(screen.queryByRole('dialog')).toBeNull();

    // Switching to Thai updates the section heading to บันทึกประจำเดือนนี้
    const langGroup = screen.getByRole('group', { name: /switch language/i });
    await user.click(within(langGroup).getByRole('button', { name: 'ไทย' }));

    const thaiNotesSection = screen.getByRole('region', { name: 'บันทึกประจำเดือนนี้' });
    expect(within(thaiNotesSection).getByRole('heading', { level: 2 })).toHaveTextContent(
      'บันทึกประจำเดือนนี้',
    );
  });
});

