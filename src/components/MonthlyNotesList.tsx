import { useId, useMemo } from 'react';
import { Pencil, StickyNote } from 'lucide-react';
import {
  formatFullDate,
  formatShortDate,
  getTranslations,
} from '../i18n/translations';
import {
  SHIFT_ORDER,
  type DaySchedule,
  type Language,
  type ShiftAssignment,
  type ShiftId,
} from '../types/schedule';
import { formatYearMonthKey } from '../utils/temporal';

export interface MonthlyNotesListProps {
  year: number;
  month: number;
  days: Record<string, DaySchedule>;
  language: Language;
  onSelectDate: (dateKey: string) => void;
}

function getOrderedShifts(shifts: readonly ShiftAssignment[] | undefined): ShiftAssignment[] {
  if (!shifts || shifts.length === 0) return [];
  const byId = new Map<ShiftId, ShiftAssignment>();
  for (const shift of shifts) {
    if (shift && !byId.has(shift.id)) {
      byId.set(shift.id, shift);
    }
  }
  const ordered: ShiftAssignment[] = [];
  for (const id of SHIFT_ORDER) {
    const found = byId.get(id);
    if (found) ordered.push(found);
  }
  return ordered;
}

export function MonthlyNotesList({
  year,
  month,
  days,
  language,
  onSelectDate,
}: MonthlyNotesListProps) {
  const headingId = useId();
  const t = getTranslations(language);

  const notedDays = useMemo(() => {
    const monthPrefix = `${formatYearMonthKey(year, month)}-`;
    const items: DaySchedule[] = [];

    for (const [key, day] of Object.entries(days)) {
      if (!day) continue;
      const dateKey = day.dateKey || key;
      if (!dateKey.startsWith(monthPrefix)) continue;
      if (typeof day.note === 'string' && day.note.trim().length > 0) {
        items.push({ ...day, dateKey });
      }
    }

    items.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    return items;
  }, [days, year, month]);

  if (notedDays.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs print:break-inside-avoid print:rounded-none print:border-[var(--border-strong)] print:shadow-none"
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70 px-3.5 py-2.5 sm:px-4 print:border-[var(--border-strong)] print:bg-[var(--bg-surface-muted)]">
        <div className="flex min-w-0 items-center gap-2">
          <StickyNote
            className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <h2
            id={headingId}
            className="truncate text-sm font-bold leading-snug text-[var(--text-primary)]"
          >
            {t.calendar.notesSectionTitle}
          </h2>
        </div>

        <span className="tabular-nums shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-xs font-semibold leading-snug text-[var(--text-secondary)] print:border-[var(--border-strong)]">
          {t.calendar.notesCount(notedDays.length)}
        </span>
      </div>

      {/* Noted Days List */}
      <ul className="divide-y divide-[var(--border-subtle)] print:divide-[var(--border-strong)]">
        {notedDays.map((day) => {
          const orderedShifts = getOrderedShifts(day.shifts);
          const leave = day.leave ?? null;
          const noteText = day.note?.trim() ?? '';
          const shortDate = formatShortDate(day.dateKey, language);
          const fullDate = formatFullDate(day.dateKey, language);

          return (
            <li key={day.dateKey} className="print:break-inside-avoid">
              <button
                type="button"
                data-note-row={day.dateKey}
                title={`${fullDate} — ${t.calendar.editNoteHint}`}
                onClick={() => onSelectDate(day.dateKey)}
                className="group flex w-full min-w-0 flex-col gap-1.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--bg-surface-muted)]/80 focus-visible:z-10 focus-visible:outline-offset-[-2px] sm:flex-row sm:items-start sm:gap-3 sm:px-4 sm:py-3 print:px-3 print:py-2 print:hover:bg-transparent"
              >
                {/* Date + Shift/Leave Context */}
                <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-1.5 sm:w-44 sm:flex-col sm:items-start sm:gap-1">
                  <span className="tabular-nums text-xs font-bold leading-snug text-[var(--text-primary)] sm:text-sm">
                    {shortDate}
                  </span>

                  {(orderedShifts.length > 0 || leave) && (
                    <span className="flex flex-wrap items-center gap-1">
                      {orderedShifts.map((shift) => (
                        <span
                          key={shift.id}
                          data-shift-pill={shift.id}
                          className={`shift-pill shift-pill--${shift.id} ${
                            shift.isOT ? 'shift-pill--ot' : ''
                          } gap-0.5 px-1.5 py-0.5 text-[10px] font-bold leading-snug sm:text-[11px]`}
                        >
                          {/* Mobile: compact shift code */}
                          <span className="sm:hidden">{t.shiftCodes[shift.id]}</span>
                          {/* Desktop: full shift label */}
                          <span className="hidden sm:inline">{t.shiftLabels[shift.id]}</span>

                          {shift.isOT && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-[9px] font-extrabold leading-none text-[var(--shift-ot-text)] sm:hidden"
                              >
                                +
                              </span>
                              <span className="shift-badge--ot ml-0.5 hidden rounded px-1 text-[9px] font-bold leading-snug uppercase sm:inline">
                                {t.otShort}
                              </span>
                            </>
                          )}
                        </span>
                      ))}

                      {leave && (
                        <span
                          data-shift-pill="leave"
                          className="shift-pill shift-pill--leave px-1.5 py-0.5 text-[10px] font-semibold leading-snug sm:text-[11px]"
                        >
                          {t.leaveLabels[leave]}
                        </span>
                      )}
                    </span>
                  )}
                </div>

                {/* Full Multi-Line Note Text */}
                <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-xs leading-snug text-[var(--text-primary)] sm:text-sm">
                    {noteText}
                  </p>

                  <span
                    aria-hidden="true"
                    className="no-print inline-flex shrink-0 items-center gap-1 pt-0.5 text-[11px] font-medium text-[var(--text-muted)] opacity-75 transition-opacity group-hover:text-[var(--accent-primary)] group-hover:opacity-100 print:hidden"
                  >
                    <Pencil className="h-3 w-3 shrink-0" />
                    <span className="hidden md:inline">{t.calendar.editNoteHint}</span>
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
