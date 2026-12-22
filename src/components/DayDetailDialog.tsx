import { useEffect, useId, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Moon,
  Sun,
  Sunset,
  Trash2,
} from 'lucide-react';
import {
  LEAVE_TYPES,
  SHIFT_ORDER,
  type DaySchedule,
  type Language,
  type LeaveType,
  type ShiftId,
} from '../types/schedule';
import { formatFullDate, getTranslations } from '../i18n/translations';
import { addDays, isValidDateKey } from '../utils/temporal';
import { ModalDialog } from './ModalDialog';

export interface DayDetailDialogProps {
  open: boolean;
  dateKey: string | null;
  daySchedule: DaySchedule | undefined;
  lang: Language;
  onClose: () => void;
  onNavigateDate: (nextDateKey: string) => void;
  onToggleShift: (dateKey: string, shiftId: ShiftId) => void;
  onToggleShiftOT: (dateKey: string, shiftId: ShiftId) => void;
  onSetLeave: (dateKey: string, leave: LeaveType | null) => void;
  onSetNote: (dateKey: string, note: string) => void;
  onClearDay: (dateKey: string) => void;
}

const SHIFT_ICONS: Readonly<Record<ShiftId, typeof Moon>> = {
  night: Moon,
  day: Sun,
  evening: Sunset,
};

const SHIFT_ACTIVE_STYLES: Readonly<
  Record<ShiftId, { card: string; icon: string; badge: string }>
> = {
  night: {
    card: 'border-[var(--shift-night-accent)] bg-[var(--shift-night-bg)] text-[var(--shift-night-text)]',
    icon: 'text-[var(--shift-night-accent)]',
    badge: 'bg-[var(--shift-night-accent)] text-white',
  },
  day: {
    card: 'border-[var(--shift-day-accent)] bg-[var(--shift-day-bg)] text-[var(--shift-day-text)]',
    icon: 'text-[var(--shift-day-accent)]',
    badge: 'bg-[var(--shift-day-accent)] text-white',
  },
  evening: {
    card: 'border-[var(--shift-evening-accent)] bg-[var(--shift-evening-bg)] text-[var(--shift-evening-text)]',
    icon: 'text-[var(--shift-evening-accent)]',
    badge: 'bg-[var(--shift-evening-accent)] text-white',
  },
};

export function DayDetailDialog({
  open,
  dateKey,
  daySchedule,
  lang,
  onClose,
  onNavigateDate,
  onToggleShift,
  onToggleShiftOT,
  onSetLeave,
  onSetNote,
  onClearDay,
}: DayDetailDialogProps) {
  const t = getTranslations(lang);
  const noteId = useId();
  const shiftsHeadingId = useId();
  const leaveHeadingId = useId();
  const [statusMessage, setStatusMessage] = useState('');

  const validDateKey = dateKey && isValidDateKey(dateKey) ? dateKey : null;
  const dialogTitle = validDateKey ? formatFullDate(validDateKey, lang) : t.dayDetail.title;

  useEffect(() => {
    setStatusMessage('');
  }, [open, validDateKey]);

  const shifts = daySchedule?.shifts ?? [];
  const activeLeave: LeaveType | null = daySchedule?.leave ?? null;
  const noteValue = daySchedule?.note ?? '';
  const isEmptyDay = shifts.length === 0 && !activeLeave && noteValue.trim().length === 0;

  const handlePrevDay = () => {
    if (!validDateKey) return;
    onNavigateDate(addDays(validDateKey, -1));
  };

  const handleNextDay = () => {
    if (!validDateKey) return;
    onNavigateDate(addDays(validDateKey, 1));
  };

  const handleShiftToggle = (shiftId: ShiftId, currentlyActive: boolean) => {
    if (!validDateKey) return;
    onToggleShift(validDateKey, shiftId);
    setStatusMessage(
      `${t.shiftFullLabels[shiftId]}: ${currentlyActive ? t.dayDetail.shiftRemoved : t.dayDetail.shiftAdded}`,
    );
  };

  const handleOtToggle = (shiftId: ShiftId, currentlyOT: boolean) => {
    if (!validDateKey) return;
    onToggleShiftOT(validDateKey, shiftId);
    setStatusMessage(
      `${t.shiftFullLabels[shiftId]}: ${currentlyOT ? t.dayDetail.otDisabled : t.dayDetail.otEnabled}`,
    );
  };

  const handleLeaveSelect = (leave: LeaveType | null) => {
    if (!validDateKey) return;
    onSetLeave(validDateKey, leave);
    const leaveName = leave ? t.leaveLabels[leave] : t.leaveNone;
    setStatusMessage(`${t.dayDetail.leaveUpdated}: ${leaveName}`);
  };

  const handleClear = () => {
    if (!validDateKey || isEmptyDay) return;
    onClearDay(validDateKey);
    setStatusMessage(t.dayDetail.dayCleared);
  };

  const headerExtra = validDateKey ? (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={handlePrevDay}
        aria-label={t.nav.prevDay}
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={handleNextDay}
        aria-label={t.nav.nextDay}
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
      >
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  return (
    <ModalDialog
      open={open && Boolean(validDateKey)}
      onClose={onClose}
      title={dialogTitle}
      variant="sheet"
      headerExtra={headerExtra}
      statusMessage={statusMessage}
      closeLabel={t.dayDetail.close}
    >
      {validDateKey && (
        <div className="space-y-5">
          {/* Shifts Section (Canonical order: Night -> Day -> Evening) */}
          <section aria-labelledby={shiftsHeadingId} className="space-y-2.5">
            <h3
              id={shiftsHeadingId}
              className="text-sm font-semibold leading-snug text-[var(--text-secondary)]"
            >
              {t.dayDetail.shiftsHeading}
            </h3>

            <div className="space-y-2.5">
              {SHIFT_ORDER.map((shiftId) => {
                const assignment = shifts.find((item) => item.id === shiftId);
                const isActive = Boolean(assignment);
                const isOT = Boolean(assignment?.isOT);
                const Icon = SHIFT_ICONS[shiftId];
                const styles = SHIFT_ACTIVE_STYLES[shiftId];

                return (
                  <div
                    key={shiftId}
                    className={`flex items-stretch gap-2 rounded-xl border p-1.5 transition-colors ${
                      isActive
                        ? styles.card
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleShiftToggle(shiftId, isActive)}
                      className="flex min-h-[54px] flex-1 items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                    >
                      <span
                        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                          isActive
                            ? 'border-current/25 bg-[var(--bg-surface)]/80'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]'
                        }`}
                        aria-hidden="true"
                      >
                        <Icon className={`h-5 w-5 ${isActive ? styles.icon : ''}`} />
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold leading-snug">
                          {t.shiftFullLabels[shiftId]}
                        </span>
                        <span
                          className={`tabular-nums block text-xs leading-snug ${
                            isActive ? 'opacity-90' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {t.shiftTimeRanges[shiftId]}
                        </span>
                      </span>

                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                          isActive
                            ? `${styles.badge} border-transparent`
                            : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    </button>

                    {assignment && (
                      <button
                        type="button"
                        aria-pressed={isOT}
                        aria-label={`${t.shiftFullLabels[shiftId]} — ${t.dayDetail.otSwitchLabel}`}
                        onClick={() => handleOtToggle(shiftId, isOT)}
                        className={`inline-flex min-h-[44px] min-w-[68px] shrink-0 flex-col items-center justify-center rounded-lg border px-2.5 py-1.5 text-xs font-bold leading-snug transition-colors ${
                          isOT
                            ? 'border-[var(--shift-ot-border)] bg-[var(--shift-ot-bg)] text-[var(--shift-ot-text)]'
                            : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]'
                        }`}
                      >
                        <span>{isOT ? t.otModifier : t.otShort}</span>
                        <span className="text-[10px] font-medium opacity-85">
                          {isOT ? t.summary.ot : t.regularLabel}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Off / Leave Section */}
          <section aria-labelledby={leaveHeadingId} className="space-y-2">
            <div>
              <h3
                id={leaveHeadingId}
                className="text-sm font-semibold leading-snug text-[var(--text-secondary)]"
              >
                {t.dayDetail.leaveHeading}
              </h3>
              <p className="mt-0.5 text-xs leading-snug text-[var(--text-muted)]">
                {t.dayDetail.leaveCoexistHint}
              </p>
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-labelledby={leaveHeadingId}>
              <button
                type="button"
                aria-pressed={activeLeave === null}
                onClick={() => handleLeaveSelect(null)}
                className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-3.5 py-2 text-sm font-medium leading-snug transition-colors ${
                  activeLeave === null
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]'
                }`}
              >
                {t.leaveNone}
              </button>

              {LEAVE_TYPES.map((leaveType) => {
                const isSelected = activeLeave === leaveType;
                return (
                  <button
                    key={leaveType}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleLeaveSelect(leaveType)}
                    className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-3.5 py-2 text-sm font-medium leading-snug transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]'
                    }`}
                  >
                    {t.leaveLabels[leaveType]}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Note Section (NEVER autoFocus so mobile keyboard stays closed) */}
          <div className="space-y-1.5">
            <label
              htmlFor={noteId}
              className="block text-sm font-semibold leading-snug text-[var(--text-secondary)]"
            >
              {t.dayDetail.noteHeading}
            </label>
            <textarea
              id={noteId}
              name="dayNote"
              rows={3}
              value={noteValue}
              onChange={(event) => onSetNote(validDateKey, event.target.value)}
              placeholder={t.dayDetail.notePlaceholder}
              className="w-full resize-y rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-base leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)]"
            />
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              onClick={handleClear}
              disabled={isEmptyDay}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-rose-300 px-3.5 py-2 text-sm font-semibold leading-snug text-rose-800 transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-500/15"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{t.dayDetail.clearDay}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] min-w-[100px] items-center justify-center rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-sm font-semibold leading-snug text-[var(--accent-primary-text)] transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              {t.common.done}
            </button>
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
