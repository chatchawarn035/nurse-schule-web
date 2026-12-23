import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { CalendarGrid } from './components/CalendarGrid';
import { DayDetailDialog } from './components/DayDetailDialog';
import { ExportDialog } from './components/ExportDialog';
import { GoogleSyncDialog } from './components/GoogleSyncDialog';
import { Header } from './components/Header';
import { MonthlyNotesList } from './components/MonthlyNotesList';
import { MonthlySummaryBar } from './components/MonthlySummaryBar';
import { QuickPaintBar } from './components/QuickPaintBar';
import { SettingsDialog } from './components/SettingsDialog';
import { useScheduleStore } from './hooks/useScheduleStore';
import { useTheme } from './hooks/useTheme';
import { formatMonthYear, getTranslations } from './i18n/translations';
import type { GoogleAuthSession } from './services/googleAuth';
import type { DaySchedule, Language, PaintTool } from './types/schedule';
import { calculateMonthlyStats } from './utils/stats';
import { Temporal, getTodayDateKey, parseDateKey } from './utils/temporal';

interface ToastState {
  id: number;
  message: string;
  showUndo: boolean;
}

export function App() {
  const {
    store,
    days,
    settings,
    storageError,
    canUndo,
    undoLastAction,
    toggleShift,
    toggleShiftOT,
    setDayLeave,
    setDayNote,
    clearDay,
    applyPaintTool,
    clearMonth,
    resetAllData,
    importDays,
    restoreMonthDays,
    updateSettings,
    updateSyncSettings,
  } = useScheduleStore();

  const { theme, resolvedTheme, systemTheme, setTheme, toggleTheme } = useTheme();

  const todayDateKey = getTodayDateKey();
  const initialToday = parseDateKey(todayDateKey);

  const [viewYear, setViewYear] = useState<number>(initialToday.year);
  const [viewMonth, setViewMonth] = useState<number>(initialToday.month);
  const [activeTool, setActiveTool] = useState<PaintTool>('inspect');
  const [otModifier, setOtModifier] = useState<boolean>(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const [syncOpen, setSyncOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);

  const [googleSession, setGoogleSession] = useState<GoogleAuthSession | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef<number>(0);
  const lastUndoableMessageRef = useRef<string | null>(null);
  const prevClientIdOverrideRef = useRef<string>(settings.sync.googleClientIdOverride);

  const t = getTranslations(settings.language);
  const anyModalOpen = selectedDateKey !== null || syncOpen || exportOpen || settingsOpen;

  const monthlyStats = useMemo(
    () => calculateMonthlyStats(days, viewYear, viewMonth),
    [days, viewYear, viewMonth],
  );

  // Sync <html lang> and localized <title>
  useEffect(() => {
    document.documentElement.lang = settings.language;
    const monthTitle = formatMonthYear(viewYear, viewMonth, settings.language);
    document.title = `${monthTitle} | ${t.appTitle}`;
  }, [settings.language, viewYear, viewMonth, t.appTitle]);

  // Clear in-memory Google session if the OAuth Client ID override changes
  useEffect(() => {
    if (prevClientIdOverrideRef.current !== settings.sync.googleClientIdOverride) {
      prevClientIdOverrideRef.current = settings.sync.googleClientIdOverride;
      setGoogleSession(null);
    }
  }, [settings.sync.googleClientIdOverride]);

  // Clean up toast timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string, showUndo = false) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const id = (toastIdRef.current += 1);
    lastUndoableMessageRef.current = showUndo ? message : null;
    setToast({ id, message, showUndo });

    toastTimerRef.current = window.setTimeout(() => {
      setToast((current) => (current && current.id === id ? null : current));
      toastTimerRef.current = null;
    }, showUndo ? 6000 : 4000);
  }, []);

  const handleDialogNotify = useCallback(
    (message: string) => {
      // Preserve an active undoable toast if a dialog emits the same confirmation right after mutation.
      if (lastUndoableMessageRef.current === message) {
        lastUndoableMessageRef.current = null;
        return;
      }
      showToast(message, false);
    },
    [showToast],
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    lastUndoableMessageRef.current = null;
    setToast(null);
  }, []);

  const handlePrevMonth = useCallback(() => {
    const prev = Temporal.PlainYearMonth.from({
      year: viewYear,
      month: viewMonth,
      calendar: 'iso8601',
    }).subtract({ months: 1 });
    setViewYear(prev.year);
    setViewMonth(prev.month);
  }, [viewYear, viewMonth]);

  const handleNextMonth = useCallback(() => {
    const next = Temporal.PlainYearMonth.from({
      year: viewYear,
      month: viewMonth,
      calendar: 'iso8601',
    }).add({ months: 1 });
    setViewYear(next.year);
    setViewMonth(next.month);
  }, [viewYear, viewMonth]);

  const handleGoToToday = useCallback(() => {
    const now = parseDateKey(getTodayDateKey());
    setViewYear(now.year);
    setViewMonth(now.month);
  }, []);

  const handleLanguageChange = useCallback(
    (language: Language) => {
      updateSettings({ language });
    },
    [updateSettings],
  );

  const handleDayClick = useCallback(
    (dateKey: string) => {
      if (activeTool === 'inspect') {
        setSelectedDateKey(dateKey);
        return;
      }

      const result = applyPaintTool(dateKey, activeTool, otModifier);
      if (activeTool === 'eraser' && result.erased) {
        showToast(t.toast.dayErased, true);
      }
    },
    [activeTool, otModifier, applyPaintTool, showToast, t.toast.dayErased],
  );

  const handleSelectNoteDate = useCallback((dateKey: string) => {
    setSelectedDateKey(dateKey);
  }, []);

  const handleNavigateDetailDate = useCallback((nextDateKey: string) => {
    setSelectedDateKey(nextDateKey);
    const parsed = parseDateKey(nextDateKey);
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
  }, []);

  const handleClearDay = useCallback(
    (dateKey: string) => {
      clearDay(dateKey);
      showToast(t.toast.dayCleared, true);
    },
    [clearDay, showToast, t.toast.dayCleared],
  );

  const handleClearMonth = useCallback((): number => {
    const count = clearMonth(viewYear, viewMonth);
    if (count > 0) {
      showToast(t.toast.monthCleared(count), true);
    }
    return count;
  }, [clearMonth, viewYear, viewMonth, showToast, t.toast]);

  const handleResetAllData = useCallback(() => {
    resetAllData();
    showToast(t.toast.allDataReset, true);
  }, [resetAllData, showToast, t.toast.allDataReset]);

  const handleImportDays = useCallback(
    (incomingDays: Record<string, DaySchedule>, mode: 'merge' | 'replace'): number => {
      const count = importDays(incomingDays, mode);
      showToast(t.toast.importedDays(count), mode === 'replace');
      return count;
    },
    [importDays, showToast, t.toast],
  );

  const handleRestoreMonthDays = useCallback(
    (
      year: number,
      month: number,
      incomingDays: Record<string, DaySchedule>,
      mode: 'merge' | 'replace',
    ): number => {
      const count = restoreMonthDays(year, month, incomingDays, mode);
      showToast(t.toast.restoredDays(count), mode === 'replace');
      return count;
    },
    [restoreMonthDays, showToast, t.toast],
  );

  const handleUndo = useCallback(() => {
    if (undoLastAction()) {
      showToast(t.toast.undone, false);
    }
  }, [undoLastAction, showToast, t.toast.undone]);

  const skipLinkLabel =
    settings.language === 'th' ? 'ข้ามไปยังปฏิทินตารางเวร' : 'Skip to schedule calendar';

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-page)] text-[var(--text-primary)] print:min-h-0 print:bg-white">
      <a
        href="#main-calendar"
        className="skip-link sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-xl focus:bg-[var(--accent-primary)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-[var(--accent-primary-text)] focus:shadow-lg"
      >
        {skipLinkLabel}
      </a>

      <Header
        year={viewYear}
        month={viewMonth}
        language={settings.language}
        resolvedTheme={resolvedTheme}
        googleUser={googleSession?.user ?? null}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        onGoToToday={handleGoToToday}
        onLanguageChange={handleLanguageChange}
        onToggleTheme={toggleTheme}
        onOpenSync={() => setSyncOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main
        id="main-calendar"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-2.5 pt-3 pb-36 outline-none sm:px-5 sm:pt-4 md:pb-8 print:max-w-none print:gap-2 print:p-0"
      >
        {storageError && (
          <div
            role="alert"
            className="no-print flex items-start gap-2.5 rounded-xl border border-[var(--shift-ot-border)] bg-[var(--shift-ot-bg)] px-3.5 py-2.5 text-xs font-medium leading-snug text-[var(--shift-ot-text)] sm:text-sm print:hidden"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.toast.storageError}</span>
          </div>
        )}

        <MonthlySummaryBar stats={monthlyStats} language={settings.language} />

        <QuickPaintBar
          activeTool={activeTool}
          otModifier={otModifier}
          language={settings.language}
          canUndo={canUndo}
          onToolChange={setActiveTool}
          onOtModifierToggle={() => setOtModifier((prev) => !prev)}
          onUndo={handleUndo}
        />

        <CalendarGrid
          year={viewYear}
          month={viewMonth}
          days={days}
          weekStartsOn={settings.weekStartsOn}
          language={settings.language}
          activeTool={activeTool}
          todayDateKey={todayDateKey}
          selectedDateKey={selectedDateKey}
          onDayClick={handleDayClick}
          onPrevMonth={handlePrevMonth}
          onNextMonth={handleNextMonth}
        />

        <MonthlyNotesList
          year={viewYear}
          month={viewMonth}
          days={days}
          language={settings.language}
          onSelectDate={handleSelectNoteDate}
        />

        {/* Print-only shift legend & attribution footer */}
        <footer className="hidden print:mt-2 print:flex print:items-center print:justify-between print:border-t print:border-slate-300 print:pt-2 print:text-xs print:text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {t.shiftLabels.night}: {t.shiftTimeRanges.night}
            </span>
            <span>
              {t.shiftLabels.day}: {t.shiftTimeRanges.day}
            </span>
            <span>
              {t.shiftLabels.evening}: {t.shiftTimeRanges.evening}
            </span>
            <span>{t.otLabel}</span>
          </div>
          <span>{t.export.imageFooter}</span>
        </footer>
      </main>

      {/* Centralized Toast Notification Bar (rendered when no modal is open so live region is never inert) */}
      {toast && !anyModalOpen && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="no-print fixed inset-x-3 bottom-24 z-40 mx-auto flex max-w-md items-center justify-between gap-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-xs font-medium leading-snug text-[var(--text-primary)] shadow-lg sm:text-sm md:right-5 md:bottom-5 md:left-auto md:mx-0 md:min-w-[280px] print:hidden"
        >
          <span className="min-w-0 flex-1">{toast.message}</span>

          <div className="flex shrink-0 items-center gap-1">
            {toast.showUndo && canUndo && (
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 text-xs font-bold leading-snug text-[var(--accent-primary-text)] transition-colors hover:bg-[var(--accent-primary-hover)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.common.undo}</span>
              </button>
            )}

            <button
              type="button"
              onClick={dismissToast}
              aria-label={t.common.close}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Day Detail Bottom Sheet / Modal */}
      <DayDetailDialog
        open={selectedDateKey !== null}
        dateKey={selectedDateKey}
        daySchedule={selectedDateKey ? days[selectedDateKey] : undefined}
        lang={settings.language}
        onClose={() => setSelectedDateKey(null)}
        onNavigateDate={handleNavigateDetailDate}
        onToggleShift={(dateKey, shiftId) => toggleShift(dateKey, shiftId)}
        onToggleShiftOT={toggleShiftOT}
        onSetLeave={setDayLeave}
        onSetNote={setDayNote}
        onClearDay={handleClearDay}
      />

      {/* Google Calendar Sync & Restore Modal */}
      <GoogleSyncDialog
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        session={googleSession}
        onSessionChange={setGoogleSession}
        year={viewYear}
        month={viewMonth}
        days={days}
        settings={settings}
        lang={settings.language}
        onUpdateSyncSettings={updateSyncSettings}
        onRestoreMonthDays={handleRestoreMonthDays}
        onOpenExportIcs={() => {
          setSyncOpen(false);
          setExportOpen(true);
        }}
        onNotify={handleDialogNotify}
      />

      {/* Export & Backup Modal */}
      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        store={store}
        year={viewYear}
        month={viewMonth}
        lang={settings.language}
        onImportDays={handleImportDays}
        onNotify={handleDialogNotify}
      />

      {/* Settings Modal */}
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        theme={theme}
        systemTheme={systemTheme}
        year={viewYear}
        month={viewMonth}
        onUpdateSettings={updateSettings}
        onUpdateSyncSettings={updateSyncSettings}
        onSetTheme={setTheme}
        onClearMonth={handleClearMonth}
        onResetAllData={handleResetAllData}
        onNotify={handleDialogNotify}
      />
    </div>
  );
}

export default App;
