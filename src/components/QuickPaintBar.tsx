import {
  CalendarOff,
  Check,
  Eraser,
  Moon,
  MousePointerClick,
  RotateCcw,
  Sun,
  Sunset,
} from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import type { Language, PaintTool, ShiftId } from '../types/schedule';

export interface QuickPaintBarProps {
  activeTool: PaintTool;
  otModifier: boolean;
  language: Language;
  canUndo?: boolean;
  onToolChange: (tool: PaintTool) => void;
  onOtModifierToggle: () => void;
  onUndo?: () => void;
}

const COMPACT_TIME_RANGES: Readonly<Record<ShiftId, string>> = {
  night: '00–08',
  day: '08–16',
  evening: '16–00',
};

function isShiftTool(tool: PaintTool): tool is ShiftId {
  return tool === 'night' || tool === 'day' || tool === 'evening';
}

export function QuickPaintBar({
  activeTool,
  otModifier,
  language,
  canUndo = false,
  onToolChange,
  onOtModifierToggle,
  onUndo,
}: QuickPaintBarProps) {
  const t = getTranslations(language);
  const isPainting = activeTool !== 'inspect';
  const shiftBrushActive = isShiftTool(activeTool);

  const activeBannerDescription = (() => {
    if (isShiftTool(activeTool)) {
      const otSuffix = otModifier ? ` ${t.paint.otToggle}` : '';
      return `${t.shiftLabels[activeTool]} (${t.shiftTimeRanges[activeTool]})${otSuffix} — ${t.paint.activeHint}`;
    }
    if (activeTool === 'off') {
      return `${t.paint.off} — ${t.paint.activeHint}`;
    }
    if (activeTool === 'eraser') {
      return `${t.paint.eraser} — ${t.paint.eraserHint}`;
    }
    return '';
  })();

  const bannerAccentClass = (() => {
    if (activeTool === 'night') {
      return 'border-[var(--shift-night-border)] bg-[var(--shift-night-bg)] text-[var(--shift-night-text)]';
    }
    if (activeTool === 'day') {
      return 'border-[var(--shift-day-border)] bg-[var(--shift-day-bg)] text-[var(--shift-day-text)]';
    }
    if (activeTool === 'evening') {
      return 'border-[var(--shift-evening-border)] bg-[var(--shift-evening-bg)] text-[var(--shift-evening-text)]';
    }
    if (activeTool === 'eraser') {
      return 'border-[var(--shift-ot-border)] bg-[var(--shift-ot-bg)] text-[var(--shift-ot-text)]';
    }
    return 'border-[var(--shift-leave-border)] bg-[var(--shift-leave-bg)] text-[var(--shift-leave-text)]';
  })();

  return (
    <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(15,23,42,0.1)] backdrop-blur-md md:static md:inset-auto md:z-auto md:rounded-xl md:border md:bg-[var(--bg-surface)] md:px-3 md:py-2 md:shadow-xs md:backdrop-blur-none print:hidden">
      <div className="mx-auto flex max-w-6xl flex-col gap-1.5">
        {/* Active Paint Mode Status Banner (above buttons on mobile, below on desktop via order) */}
        {isPainting && (
          <div
            role="status"
            aria-live="polite"
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium leading-snug md:order-2 ${bannerAccentClass}`}
          >
            <div className="min-w-0 flex-1">
              <span className="font-bold">{t.paint.activeBannerPrefix}</span>{' '}
              <span>{activeBannerDescription}</span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {canUndo && onUndo && (
                <button
                  type="button"
                  onClick={onUndo}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-current/25 bg-[var(--bg-surface)] px-2.5 text-xs font-semibold leading-snug text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.paint.undo}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToolChange('inspect')}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-bold leading-snug text-[var(--accent-primary-text)] shadow-xs transition-colors hover:bg-[var(--accent-primary-hover)]"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.paint.done}</span>
              </button>
            </div>
          </div>
        )}

        {/* Quick Paint Tool Buttons */}
        <div
          role="toolbar"
          aria-label={t.paint.toolbarLabel}
          className="flex items-stretch justify-between gap-1 overflow-x-auto md:order-1 md:flex-wrap md:justify-start md:gap-1.5 md:overflow-visible"
        >
          {/* Inspect (default mode) */}
          <button
            type="button"
            aria-pressed={activeTool === 'inspect'}
            onClick={() => onToolChange('inspect')}
            className={`inline-flex min-h-[44px] min-w-[46px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-[11px] font-semibold leading-snug transition-colors md:min-h-[38px] md:flex-none md:flex-row md:gap-1.5 md:px-3 md:text-xs ${
              activeTool === 'inspect'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)] shadow-xs'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <MousePointerClick className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="max-w-full truncate">{t.paint.inspect}</span>
          </button>

          <span
            aria-hidden="true"
            className="hidden self-center border-l border-[var(--border-subtle)] md:mx-0.5 md:inline-block md:h-6"
          />

          {/* Night Shift Brush (00:00–08:00) */}
          <button
            type="button"
            aria-pressed={activeTool === 'night'}
            onClick={() => onToolChange('night')}
            className={`inline-flex min-h-[44px] min-w-[46px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-[11px] font-semibold leading-snug transition-colors md:min-h-[38px] md:flex-none md:flex-row md:gap-1.5 md:px-3 md:text-xs ${
              activeTool === 'night'
                ? 'shift-pill--night ring-2 ring-[var(--shift-night-accent)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--shift-night-bg)]/60 hover:text-[var(--shift-night-text)]'
            }`}
          >
            <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.shiftLabels.night}</span>
            <span className="tabular-nums hidden text-[11px] opacity-80 md:inline">
              {COMPACT_TIME_RANGES.night}
            </span>
          </button>

          {/* Day Shift Brush (08:00–16:00) */}
          <button
            type="button"
            aria-pressed={activeTool === 'day'}
            onClick={() => onToolChange('day')}
            className={`inline-flex min-h-[44px] min-w-[46px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-[11px] font-semibold leading-snug transition-colors md:min-h-[38px] md:flex-none md:flex-row md:gap-1.5 md:px-3 md:text-xs ${
              activeTool === 'day'
                ? 'shift-pill--day ring-2 ring-[var(--shift-day-accent)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--shift-day-bg)]/60 hover:text-[var(--shift-day-text)]'
            }`}
          >
            <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.shiftLabels.day}</span>
            <span className="tabular-nums hidden text-[11px] opacity-80 md:inline">
              {COMPACT_TIME_RANGES.day}
            </span>
          </button>

          {/* Evening Shift Brush (16:00–00:00) */}
          <button
            type="button"
            aria-pressed={activeTool === 'evening'}
            onClick={() => onToolChange('evening')}
            className={`inline-flex min-h-[44px] min-w-[46px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-[11px] font-semibold leading-snug transition-colors md:min-h-[38px] md:flex-none md:flex-row md:gap-1.5 md:px-3 md:text-xs ${
              activeTool === 'evening'
                ? 'shift-pill--evening ring-2 ring-[var(--shift-evening-accent)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--shift-evening-bg)]/60 hover:text-[var(--shift-evening-text)]'
            }`}
          >
            <Sunset className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.shiftLabels.evening}</span>
            <span className="tabular-nums hidden text-[11px] opacity-80 md:inline">
              {COMPACT_TIME_RANGES.evening}
            </span>
          </button>

          {/* +OT Modifier Toggle (pairs with Night/Day/Evening brushes) */}
          <button
            type="button"
            aria-pressed={otModifier}
            aria-label={`${t.paint.otToggle} — ${t.paint.otToggleAria}`}
            onClick={onOtModifierToggle}
            className={`inline-flex min-h-[44px] min-w-[46px] flex-1 flex-col items-center justify-center rounded-xl border px-1.5 py-1 text-xs font-extrabold leading-snug transition-all md:min-h-[38px] md:flex-none md:px-3 ${
              otModifier
                ? shiftBrushActive
                  ? 'shift-badge--ot ring-2 ring-[var(--shift-ot-border)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                  : 'shift-badge--ot opacity-85'
                : shiftBrushActive
                  ? 'border-[var(--shift-ot-border)]/60 bg-[var(--bg-surface)] text-[var(--shift-ot-text)] hover:bg-[var(--shift-ot-bg)]/70'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] opacity-75 hover:border-[var(--shift-ot-border)]/50 hover:text-[var(--shift-ot-text)] hover:opacity-100'
            }`}
          >
            <span>{t.paint.otToggle}</span>
          </button>

          <span
            aria-hidden="true"
            className="hidden self-center border-l border-[var(--border-subtle)] md:mx-0.5 md:inline-block md:h-6"
          />

          {/* Off Brush */}
          <button
            type="button"
            aria-pressed={activeTool === 'off'}
            onClick={() => onToolChange('off')}
            className={`inline-flex min-h-[44px] min-w-[46px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-[11px] font-semibold leading-snug transition-colors md:min-h-[38px] md:flex-none md:flex-row md:gap-1.5 md:px-3 md:text-xs ${
              activeTool === 'off'
                ? 'shift-pill--leave ring-2 ring-[var(--border-strong)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--shift-leave-bg)] hover:text-[var(--shift-leave-text)]'
            }`}
          >
            <CalendarOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.leaveLabels.off}</span>
          </button>

          {/* Eraser Brush (clears shifts + leave, keeps notes) */}
          <button
            type="button"
            aria-pressed={activeTool === 'eraser'}
            onClick={() => onToolChange('eraser')}
            className={`inline-flex min-h-[44px] min-w-[46px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-[11px] font-semibold leading-snug transition-colors md:min-h-[38px] md:flex-none md:flex-row md:gap-1.5 md:px-3 md:text-xs ${
              activeTool === 'eraser'
                ? 'shift-badge--ot ring-2 ring-[var(--shift-ot-border)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--shift-ot-bg)]/50 hover:text-[var(--shift-ot-text)]'
            }`}
          >
            <Eraser className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.paint.eraser}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
