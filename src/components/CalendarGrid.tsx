import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Moon, StickyNote, Sun, Sunset } from 'lucide-react';
import {
  formatFullDate,
  getTranslations,
  getWeekdayLabels,
} from '../i18n/translations';
import {
  SHIFT_ORDER,
  type DaySchedule,
  type Language,
  type PaintTool,
  type ShiftAssignment,
  type ShiftId,
  type WeekStartsOn,
} from '../types/schedule';
import {
  Temporal,
  addDays,
  formatYearMonthKey,
  getMonthGridDays,
  getTodayDateKey,
  parseDateKey,
} from '../utils/temporal';

export interface CalendarGridProps {
  year: number;
  month: number;
  days: Record<string, DaySchedule>;
  weekStartsOn: WeekStartsOn;
  language: Language;
  activeTool: PaintTool;
  todayDateKey?: string;
  selectedDateKey?: string | null;
  onDayClick: (dateKey: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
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

function renderShiftIcon(shiftId: ShiftId) {
  switch (shiftId) {
    case 'night':
      return <Moon className="hidden h-3 w-3 shrink-0 lg:inline" aria-hidden="true" />;
    case 'day':
      return <Sun className="hidden h-3 w-3 shrink-0 lg:inline" aria-hidden="true" />;
    case 'evening':
      return <Sunset className="hidden h-3 w-3 shrink-0 lg:inline" aria-hidden="true" />;
  }
}

function getDefaultFocusedDateKey(
  year: number,
  month: number,
  todayKey: string,
): string {
  const monthPrefix = `${formatYearMonthKey(year, month)}-`;
  if (todayKey.startsWith(monthPrefix)) {
    return todayKey;
  }
  return `${monthPrefix}01`;
}

export function CalendarGrid({
  year,
  month,
  days,
  weekStartsOn,
  language,
  activeTool,
  todayDateKey,
  selectedDateKey = null,
  onDayClick,
  onPrevMonth,
  onNextMonth,
}: CalendarGridProps) {
  const t = getTranslations(language);
  const resolvedTodayKey = todayDateKey ?? getTodayDateKey();
  const isPaintMode = activeTool !== 'inspect';

  const gridDays = useMemo(
    () => getMonthGridDays(year, month, weekStartsOn),
    [year, month, weekStartsOn],
  );
  const weekdayLabels = useMemo(
    () => getWeekdayLabels(language, weekStartsOn),
    [language, weekStartsOn],
  );

  const cellRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingFocusDateKeyRef = useRef<string | null>(null);

  const [focusedDateKey, setFocusedDateKey] = useState<string>(() =>
    getDefaultFocusedDateKey(year, month, resolvedTodayKey),
  );

  // Sync roving tabindex target when visible month changes, honoring keyboard cross-month focus.
  useEffect(() => {
    const pendingKey = pendingFocusDateKeyRef.current;
    if (pendingKey) {
      const targetInGrid = gridDays.some((cell) => cell.dateKey === pendingKey);
      const resolvedKey = targetInGrid
        ? pendingKey
        : getDefaultFocusedDateKey(year, month, resolvedTodayKey);
      pendingFocusDateKeyRef.current = null;
      setFocusedDateKey(resolvedKey);
      const button = cellRefs.current.get(resolvedKey);
      if (button) {
        button.focus();
      }
      return;
    }

    const defaultKey = getDefaultFocusedDateKey(year, month, resolvedTodayKey);
    setFocusedDateKey((prev) => {
      const prevInCurrentMonth = gridDays.some(
        (cell) => cell.dateKey === prev && cell.inCurrentMonth,
      );
      return prevInCurrentMonth ? prev : defaultKey;
    });
  }, [year, month, gridDays, resolvedTodayKey]);

  const effectiveFocusedDateKey = useMemo(() => {
    if (gridDays.some((cell) => cell.dateKey === focusedDateKey)) {
      return focusedDateKey;
    }
    const defaultKey = getDefaultFocusedDateKey(year, month, resolvedTodayKey);
    if (gridDays.some((cell) => cell.dateKey === defaultKey)) {
      return defaultKey;
    }
    return gridDays[0]?.dateKey ?? '';
  }, [focusedDateKey, gridDays, year, month, resolvedTodayKey]);

  const moveFocusToDate = (targetDateKey: string) => {
    const inGrid = gridDays.some((cell) => cell.dateKey === targetDateKey);
    if (inGrid) {
      setFocusedDateKey(targetDateKey);
      cellRefs.current.get(targetDateKey)?.focus();
      return;
    }

    const firstGridDate = gridDays[0]?.dateKey;
    const lastGridDate = gridDays[gridDays.length - 1]?.dateKey;
    pendingFocusDateKeyRef.current = targetDateKey;
    if (firstGridDate && targetDateKey < firstGridDate) {
      onPrevMonth();
    } else if (lastGridDate && targetDateKey > lastGridDate) {
      onNextMonth();
    }
  };

  const handleCellKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    dateKey: string,
    index: number,
  ) => {
    switch (event.key) {
      case 'ArrowLeft': {
        event.preventDefault();
        moveFocusToDate(addDays(dateKey, -1));
        break;
      }
      case 'ArrowRight': {
        event.preventDefault();
        moveFocusToDate(addDays(dateKey, 1));
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        moveFocusToDate(addDays(dateKey, -7));
        break;
      }
      case 'ArrowDown': {
        event.preventDefault();
        moveFocusToDate(addDays(dateKey, 7));
        break;
      }
      case 'Home': {
        event.preventDefault();
        const rowStartIndex = Math.floor(index / 7) * 7;
        const target = gridDays[rowStartIndex];
        if (target) moveFocusToDate(target.dateKey);
        break;
      }
      case 'End': {
        event.preventDefault();
        const rowEndIndex = Math.min(gridDays.length - 1, Math.floor(index / 7) * 7 + 6);
        const target = gridDays[rowEndIndex];
        if (target) moveFocusToDate(target.dateKey);
        break;
      }
      case 'PageUp': {
        event.preventDefault();
        const prevMonthDate = Temporal.PlainDate.from(parseDateKey(dateKey))
          .subtract({ months: 1 })
          .toString();
        pendingFocusDateKeyRef.current = prevMonthDate;
        onPrevMonth();
        break;
      }
      case 'PageDown': {
        event.preventDefault();
        const nextMonthDate = Temporal.PlainDate.from(parseDateKey(dateKey))
          .add({ months: 1 })
          .toString();
        pendingFocusDateKeyRef.current = nextMonthDate;
        onNextMonth();
        break;
      }
      default:
        break;
    }
  };

  const paintModeFrameClass = (() => {
    if (!isPaintMode) {
      return 'border-[var(--border-subtle)]';
    }
    if (activeTool === 'night') {
      return 'border-[var(--shift-night-accent)] ring-2 ring-[var(--shift-night-accent)]/30';
    }
    if (activeTool === 'day') {
      return 'border-[var(--shift-day-accent)] ring-2 ring-[var(--shift-day-accent)]/30';
    }
    if (activeTool === 'evening') {
      return 'border-[var(--shift-evening-accent)] ring-2 ring-[var(--shift-evening-accent)]/30';
    }
    if (activeTool === 'eraser') {
      return 'border-[var(--shift-ot-border)] ring-2 ring-[var(--shift-ot-border)]/25';
    }
    return 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/25';
  })();

  return (
    <section
      aria-label={t.calendar.gridLabel}
      data-paint-mode={activeTool}
      className={`overflow-hidden rounded-2xl border bg-[var(--bg-surface)] shadow-xs transition-shadow print:rounded-none print:border-[var(--border-strong)] print:shadow-none ${paintModeFrameClass}`}
    >
      {/* Weekday Header Row */}
      <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70">
        {weekdayLabels.map((weekday, idx) => {
          const dow = (weekStartsOn + idx) % 7;
          const isWeekendHeader = dow === 0 || dow === 6;

          return (
            <div
              key={weekday.long}
              title={weekday.long}
              className={`px-1 py-2 text-center text-xs font-semibold leading-snug tracking-wide sm:px-2 sm:py-2.5 ${
                isWeekendHeader
                  ? 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {weekday.short}
            </div>
          );
        })}
      </div>

      {/* 7-Column Month Grid */}
      <div className="grid grid-cols-7 gap-px bg-[var(--border-subtle)]">
        {gridDays.map((cell, index) => {
          const daySchedule = days[cell.dateKey];
          const orderedShifts = getOrderedShifts(daySchedule?.shifts);
          const leave = daySchedule?.leave ?? null;
          const note = daySchedule?.note?.trim() ?? '';
          const hasNote = note.length > 0;
          const isToday = cell.dateKey === resolvedTodayKey;
          const isSelected = selectedDateKey === cell.dateKey;
          const isWeekend = cell.dayOfWeek === 0 || cell.dayOfWeek === 6;
          const isFocusable = cell.dateKey === effectiveFocusedDateKey;

          // Build rich screen-reader accessible label
          const labelParts: string[] = [formatFullDate(cell.dateKey, language)];
          if (isToday) {
            labelParts.push(t.calendar.todayBadge);
          }
          if (orderedShifts.length > 0) {
            for (const shift of orderedShifts) {
              const shiftPart = `${t.shiftFullLabels[shift.id]} ${t.shiftTimeRanges[shift.id]}${
                shift.isOT ? ` ${t.otLabel}` : ''
              }`;
              labelParts.push(shiftPart);
            }
          }
          if (leave) {
            labelParts.push(t.leaveLabels[leave]);
          }
          if (orderedShifts.length === 0 && !leave) {
            labelParts.push(t.calendar.emptyDay);
          }
          if (hasNote) {
            labelParts.push(t.calendar.hasNote);
          }

          return (
            <button
              key={cell.dateKey}
              ref={(el) => {
                if (el) {
                  cellRefs.current.set(cell.dateKey, el);
                } else {
                  cellRefs.current.delete(cell.dateKey);
                }
              }}
              type="button"
              tabIndex={isFocusable ? 0 : -1}
              data-date={cell.dateKey}
              aria-label={labelParts.join(', ')}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => {
                setFocusedDateKey(cell.dateKey);
                onDayClick(cell.dateKey);
              }}
              onFocus={() => setFocusedDateKey(cell.dateKey)}
              onKeyDown={(event) => handleCellKeyDown(event, cell.dateKey, index)}
              className={`print-calendar-cell group relative flex min-h-[76px] w-full min-w-0 flex-col p-1 text-left transition-colors focus-visible:z-10 focus-visible:outline-offset-[-2px] sm:min-h-[104px] sm:p-2 ${
                isWeekend
                  ? 'bg-[var(--bg-surface-muted)]'
                  : 'bg-[var(--bg-surface)]'
              } ${
                isSelected
                  ? 'ring-2 ring-inset ring-[var(--accent-primary)]'
                  : isPaintMode
                    ? 'cursor-pointer hover:ring-2 hover:ring-inset hover:ring-[var(--accent-primary)]/45'
                    : 'hover:bg-[var(--bg-surface-muted)]'
              }`}
            >
              <span
                className={`flex w-full min-w-0 flex-1 flex-col justify-between gap-1 sm:gap-1.5 ${
                  !cell.inCurrentMonth ? 'opacity-50' : ''
                }`}
              >
                {/* Top Row: Day Number + Note Indicator */}
                <span className="flex w-full items-center justify-between gap-0.5">
                  <span
                    className={`tabular-nums inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-xs font-semibold leading-none sm:h-6 sm:min-w-[24px] sm:text-sm ${
                      isToday
                        ? 'bg-[var(--accent-primary)] font-bold text-[var(--accent-primary-text)] shadow-xs'
                        : cell.inCurrentMonth
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {cell.day}
                  </span>

                  {hasNote && (
                    <span
                      aria-hidden="true"
                      title={note}
                      className="inline-flex items-center text-[var(--text-muted)]"
                    >
                      <StickyNote className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                    </span>
                  )}
                </span>

                {/* Middle Row: Assigned Shifts (canonical order: night -> day -> evening) */}
                <span className="flex w-full flex-1 flex-col justify-start gap-1">
                  {orderedShifts.length > 0 && (
                    <>
                      {/* Mobile (< sm): Up to 3 compact pills side-by-side with fused OT badge */}
                      <span className="flex w-full flex-wrap items-center gap-[2px] sm:hidden">
                        {orderedShifts.map((shift) => (
                          <span
                            key={shift.id}
                            data-shift-pill={shift.id}
                            className={`shift-pill shift-pill--${shift.id} ${
                              shift.isOT ? 'shift-pill--ot' : ''
                            } px-[3px] py-0.5 text-[10px] font-bold leading-snug`}
                          >
                            <span>{t.shiftCodes[shift.id]}</span>
                            {shift.isOT && (
                              <span
                                aria-hidden="true"
                                className="ml-[1px] text-[9px] font-extrabold leading-none text-[var(--shift-ot-text)]"
                              >
                                +
                              </span>
                            )}
                          </span>
                        ))}
                      </span>

                      {/* Desktop/Tablet (sm:+): Full time-range pills + crisp OT tag */}
                      <span className="hidden w-full flex-col gap-1 sm:flex">
                        {orderedShifts.map((shift) => (
                          <span
                            key={shift.id}
                            data-shift-pill={shift.id}
                            className={`shift-pill shift-pill--${shift.id} ${
                              shift.isOT ? 'shift-pill--ot' : ''
                            } w-full justify-between gap-1 px-1.5 py-0.5 text-[10px] leading-snug lg:text-[11px]`}
                          >
                            <span className="flex min-w-0 flex-wrap items-center gap-x-1">
                              {renderShiftIcon(shift.id)}
                              <span className="font-semibold">
                                {t.shiftLabels[shift.id]}
                              </span>
                              <span className="tabular-nums opacity-90">
                                {t.shiftTimeRanges[shift.id]}
                              </span>
                            </span>
                            {shift.isOT && (
                              <span className="shift-badge--ot shrink-0 rounded px-1 text-[9px] font-bold leading-snug uppercase">
                                {t.otShort}
                              </span>
                            )}
                          </span>
                        ))}
                      </span>
                    </>
                  )}
                </span>

                {/* Bottom Slot: Slim Leave Chip + Mobile/Desktop Note Preview */}
                {(leave || hasNote) && (
                  <span className="flex w-full min-w-0 flex-col gap-0.5">
                    {leave && (
                      <span
                        data-shift-pill="leave"
                        className="shift-pill shift-pill--leave w-full justify-center px-1 py-0.5 text-[10px] font-semibold leading-snug sm:justify-start sm:px-1.5 sm:text-[11px]"
                      >
                        <span className="truncate">{t.leaveLabels[leave]}</span>
                      </span>
                    )}

                    {hasNote && (
                      <span
                        data-note-preview
                        className="block w-full min-w-0 truncate rounded-r-sm border-l-2 border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/[0.06] px-1 py-[1px] text-left text-[9px] leading-snug text-[var(--text-secondary)] sm:whitespace-normal sm:line-clamp-2 sm:break-words sm:px-1.5 sm:py-0.5 sm:text-[10px]"
                      >
                        {note}
                      </span>
                    )}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
