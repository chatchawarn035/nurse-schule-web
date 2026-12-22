import { CalendarOff, Clock, Moon, Sun, Sunset, Zap } from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import type { Language } from '../types/schedule';
import type { MonthlyStats } from '../utils/stats';

export interface MonthlySummaryBarProps {
  stats: MonthlyStats;
  language: Language;
}

export function MonthlySummaryBar({ stats, language }: MonthlySummaryBarProps) {
  const t = getTranslations(language);

  const hoursBreakdown = `${t.summary.regularHours}: ${stats.regularHours}${t.summary.hoursUnit} · ${t.summary.otHours}: ${stats.otHours}${t.summary.hoursUnit}`;

  return (
    <section
      aria-label={t.summary.ariaLabel}
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 shadow-xs print:border-[var(--border-strong)] print:shadow-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Shift & Leave count chips */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Night (00:00–08:00) */}
          <span
            data-shift-pill="night"
            title={`${t.shiftFullLabels.night} (${t.shiftTimeRanges.night})`}
            className="shift-pill shift-pill--night gap-1 px-2 py-1 text-xs leading-snug"
          >
            <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.summary.night}</span>
            <span className="tabular-nums font-bold">{stats.nightCount}</span>
          </span>

          {/* Day (08:00–16:00) */}
          <span
            data-shift-pill="day"
            title={`${t.shiftFullLabels.day} (${t.shiftTimeRanges.day})`}
            className="shift-pill shift-pill--day gap-1 px-2 py-1 text-xs leading-snug"
          >
            <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.summary.day}</span>
            <span className="tabular-nums font-bold">{stats.dayCount}</span>
          </span>

          {/* Evening (16:00–00:00) */}
          <span
            data-shift-pill="evening"
            title={`${t.shiftFullLabels.evening} (${t.shiftTimeRanges.evening})`}
            className="shift-pill shift-pill--evening gap-1 px-2 py-1 text-xs leading-snug"
          >
            <Sunset className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.summary.evening}</span>
            <span className="tabular-nums font-bold">{stats.eveningCount}</span>
          </span>

          {/* Overtime (OT) */}
          <span
            data-shift-pill="ot"
            title={t.otLabel}
            className={`shift-pill gap-1 px-2 py-1 text-xs leading-snug ${
              stats.otCount > 0
                ? 'shift-badge--ot'
                : 'border-[var(--shift-ot-border)]/40 bg-[var(--shift-ot-bg)]/60 text-[var(--shift-ot-text)]'
            }`}
          >
            <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.summary.ot}</span>
            <span className="tabular-nums font-bold">{stats.otCount}</span>
          </span>

          {/* Off / Leave */}
          <span
            data-shift-pill="leave"
            title={t.dayDetail.leaveHeading}
            className="shift-pill shift-pill--leave gap-1 px-2 py-1 text-xs leading-snug"
          >
            <CalendarOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.summary.off}</span>
            <span className="tabular-nums font-bold">{stats.offLeaveCount}</span>
          </span>
        </div>

        {/* Total Scheduled Hours */}
        <div
          title={hoursBreakdown}
          className="ml-auto flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs leading-snug text-[var(--text-primary)]"
        >
          <Clock
            className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          <span className="text-[var(--text-secondary)]">{t.summary.totalHours}</span>
          <span className="tabular-nums text-sm font-bold text-[var(--text-primary)]">
            {stats.totalHours}
            {t.summary.hoursUnit}
          </span>
          {stats.otHours > 0 && (
            <span className="tabular-nums hidden text-[11px] font-medium text-[var(--shift-ot-text)] sm:inline">
              ({stats.regularHours}
              {t.summary.hoursUnit} + {stats.otHours}
              {t.summary.hoursUnit} {t.summary.otHours})
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
