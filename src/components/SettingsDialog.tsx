import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Monitor,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_SYNC_SETTINGS,
  type ScheduleSettings,
  type SyncSettings,
  type ThemePreference,
} from '../types/schedule';
import { formatMonthYear, getTranslations } from '../i18n/translations';
import { ModalDialog } from './ModalDialog';

export interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: ScheduleSettings;
  theme: ThemePreference;
  systemTheme: 'light' | 'dark';
  year: number;
  month: number;
  onUpdateSettings: (partial: Partial<Omit<ScheduleSettings, 'sync'>>) => void;
  onUpdateSyncSettings: (partial: Partial<SyncSettings>) => void;
  onSetTheme: (pref: ThemePreference) => void;
  onClearMonth: () => number;
  onResetAllData: () => void;
  onNotify?: (message: string) => void;
}

type PendingDangerAction = 'clearMonth' | 'resetAll' | null;

export function SettingsDialog({
  open,
  onClose,
  settings,
  theme,
  systemTheme,
  year,
  month,
  onUpdateSettings,
  onUpdateSyncSettings,
  onSetTheme,
  onClearMonth,
  onResetAllData,
  onNotify,
}: SettingsDialogProps) {
  const t = getTranslations(settings.language);
  const langHeadingId = useId();
  const themeHeadingId = useId();
  const weekStartHeadingId = useId();
  const syncHeadingId = useId();
  const dangerHeadingId = useId();
  const calendarNameId = useId();
  const tagPrefixId = useId();
  const syncLeaveId = useId();
  const clientIdInputId = useId();
  const envNoteId = useId();

  const cancelConfirmBtnRef = useRef<HTMLButtonElement>(null);

  const [calendarNameDraft, setCalendarNameDraft] = useState(settings.sync.dedicatedCalendarName);
  const [tagPrefixDraft, setTagPrefixDraft] = useState(settings.sync.eventTagPrefix);
  const [clientIdDraft, setClientIdDraft] = useState(settings.sync.googleClientIdOverride);
  const [pendingDanger, setPendingDanger] = useState<PendingDangerAction>(null);
  const [statusMessage, setStatusMessage] = useState('');

  const envClientId =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.VITE_GOOGLE_CLIENT_ID === 'string'
      ? import.meta.env.VITE_GOOGLE_CLIENT_ID.trim()
      : '';

  const monthTitle = formatMonthYear(year, month, settings.language);

  useEffect(() => {
    if (open) {
      setCalendarNameDraft(settings.sync.dedicatedCalendarName);
      setTagPrefixDraft(settings.sync.eventTagPrefix);
      setClientIdDraft(settings.sync.googleClientIdOverride);
      setPendingDanger(null);
    } else {
      setPendingDanger(null);
      setStatusMessage('');
    }
  }, [
    open,
    settings.sync.dedicatedCalendarName,
    settings.sync.eventTagPrefix,
    settings.sync.googleClientIdOverride,
  ]);

  // Ensure Cancel receives focus whenever the destructive confirmation panel opens
  useEffect(() => {
    if (pendingDanger) {
      cancelConfirmBtnRef.current?.focus();
    }
  }, [pendingDanger]);

  const commitCalendarName = () => {
    const trimmed = calendarNameDraft.trim() || DEFAULT_SYNC_SETTINGS.dedicatedCalendarName;
    setCalendarNameDraft(trimmed);
    if (trimmed !== settings.sync.dedicatedCalendarName) {
      onUpdateSyncSettings({ dedicatedCalendarName: trimmed });
    }
  };

  const commitTagPrefix = () => {
    const trimmed = tagPrefixDraft.trim();
    setTagPrefixDraft(trimmed);
    if (trimmed !== settings.sync.eventTagPrefix) {
      onUpdateSyncSettings({ eventTagPrefix: trimmed });
    }
  };

  const commitClientId = () => {
    const trimmed = clientIdDraft.trim();
    setClientIdDraft(trimmed);
    if (trimmed !== settings.sync.googleClientIdOverride) {
      onUpdateSyncSettings({ googleClientIdOverride: trimmed });
    }
  };

  const handleSyncPrefsSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const resolvedCalendarName =
      calendarNameDraft.trim() || DEFAULT_SYNC_SETTINGS.dedicatedCalendarName;
    const resolvedTagPrefix = tagPrefixDraft.trim();
    const resolvedClientId = clientIdDraft.trim();

    setCalendarNameDraft(resolvedCalendarName);
    setTagPrefixDraft(resolvedTagPrefix);
    setClientIdDraft(resolvedClientId);

    onUpdateSyncSettings({
      dedicatedCalendarName: resolvedCalendarName,
      eventTagPrefix: resolvedTagPrefix,
      googleClientIdOverride: resolvedClientId,
    });
    setStatusMessage(t.common.save);
  };

  const handleConfirmDanger = () => {
    if (pendingDanger === 'clearMonth') {
      const count = onClearMonth();
      const msg = t.toast.monthCleared(count);
      setStatusMessage(msg);
      onNotify?.(msg);
    } else if (pendingDanger === 'resetAll') {
      onResetAllData();
      setStatusMessage(t.toast.allDataReset);
      onNotify?.(t.toast.allDataReset);
    }
    setPendingDanger(null);
  };

  const systemThemeLabel =
    systemTheme === 'dark' ? t.settings.themeCurrentlyDark : t.settings.themeCurrentlyLight;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t.settings.title}
      variant="modal"
      statusMessage={statusMessage}
      closeLabel={t.common.close}
    >
      <div className="space-y-5">
        {/* Language */}
        <section aria-labelledby={langHeadingId} className="space-y-2">
          <h3
            id={langHeadingId}
            className="text-sm font-semibold leading-snug text-[var(--text-secondary)]"
          >
            {t.settings.languageLabel}
          </h3>
          <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby={langHeadingId}>
            <button
              type="button"
              lang="en"
              aria-pressed={settings.language === 'en'}
              onClick={() => onUpdateSettings({ language: 'en' })}
              className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-3.5 py-2 text-sm font-semibold leading-snug transition-colors ${
                settings.language === 'en'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              }`}
            >
              {t.settings.languageEn}
            </button>
            <button
              type="button"
              lang="th"
              aria-pressed={settings.language === 'th'}
              onClick={() => onUpdateSettings({ language: 'th' })}
              className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-3.5 py-2 text-sm font-semibold leading-snug transition-colors ${
                settings.language === 'th'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              }`}
            >
              {t.settings.languageTh}
            </button>
          </div>
        </section>

        {/* Theme (3-state: System (currently Light/Dark), Light, Dark) */}
        <section aria-labelledby={themeHeadingId} className="space-y-2">
          <h3
            id={themeHeadingId}
            className="text-sm font-semibold leading-snug text-[var(--text-secondary)]"
          >
            {t.settings.themeLabel}
          </h3>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-labelledby={themeHeadingId}
          >
            <button
              type="button"
              aria-pressed={theme === 'system'}
              onClick={() => onSetTheme('system')}
              className={`inline-flex min-h-[44px] flex-1 basis-full items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold leading-snug transition-colors sm:basis-auto ${
                theme === 'system'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              }`}
            >
              <Monitor className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{systemThemeLabel}</span>
            </button>

            <button
              type="button"
              aria-pressed={theme === 'light'}
              onClick={() => onSetTheme('light')}
              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold leading-snug transition-colors ${
                theme === 'light'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              }`}
            >
              <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.settings.themeLight}</span>
            </button>

            <button
              type="button"
              aria-pressed={theme === 'dark'}
              onClick={() => onSetTheme('dark')}
              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold leading-snug transition-colors ${
                theme === 'dark'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              }`}
            >
              <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.settings.themeDark}</span>
            </button>
          </div>
        </section>

        {/* Week Starts On */}
        <section aria-labelledby={weekStartHeadingId} className="space-y-2">
          <h3
            id={weekStartHeadingId}
            className="text-sm font-semibold leading-snug text-[var(--text-secondary)]"
          >
            {t.settings.weekStartLabel}
          </h3>
          <div
            className="grid grid-cols-2 gap-2"
            role="group"
            aria-labelledby={weekStartHeadingId}
          >
            <button
              type="button"
              aria-pressed={settings.weekStartsOn === 0}
              onClick={() => onUpdateSettings({ weekStartsOn: 0 })}
              className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-3.5 py-2 text-sm font-semibold leading-snug transition-colors ${
                settings.weekStartsOn === 0
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              }`}
            >
              {t.settings.weekStartSunday}
            </button>
            <button
              type="button"
              aria-pressed={settings.weekStartsOn === 1}
              onClick={() => onUpdateSettings({ weekStartsOn: 1 })}
              className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-3.5 py-2 text-sm font-semibold leading-snug transition-colors ${
                settings.weekStartsOn === 1
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              }`}
            >
              {t.settings.weekStartMonday}
            </button>
          </div>
        </section>

        {/* Google Calendar Sync Preferences */}
        <form
          onSubmit={handleSyncPrefsSubmit}
          aria-labelledby={syncHeadingId}
          className="space-y-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-4"
        >
          <h3
            id={syncHeadingId}
            className="text-sm font-semibold leading-snug text-[var(--text-primary)]"
          >
            {t.settings.syncSectionTitle}
          </h3>

          <div className="space-y-1.5">
            <label
              htmlFor={calendarNameId}
              className="block text-xs font-semibold leading-snug text-[var(--text-secondary)]"
            >
              {t.settings.calendarNameLabel}
            </label>
            <input
              id={calendarNameId}
              name="dedicatedCalendarName"
              type="text"
              value={calendarNameDraft}
              onChange={(event) => setCalendarNameDraft(event.target.value)}
              onBlur={commitCalendarName}
              placeholder={DEFAULT_SYNC_SETTINGS.dedicatedCalendarName}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={tagPrefixId}
              className="block text-xs font-semibold leading-snug text-[var(--text-secondary)]"
            >
              {t.settings.tagPrefixLabel}
            </label>
            <input
              id={tagPrefixId}
              name="eventTagPrefix"
              type="text"
              value={tagPrefixDraft}
              onChange={(event) => setTagPrefixDraft(event.target.value)}
              onBlur={commitTagPrefix}
              placeholder={DEFAULT_SYNC_SETTINGS.eventTagPrefix}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="flex min-h-[44px] items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2">
            <input
              id={syncLeaveId}
              name="syncLeaveEvents"
              type="checkbox"
              checked={settings.sync.syncLeaveEvents}
              onChange={(event) =>
                onUpdateSyncSettings({ syncLeaveEvents: event.target.checked })
              }
              className="h-5 w-5 shrink-0 rounded accent-[var(--accent-primary)]"
            />
            <label
              htmlFor={syncLeaveId}
              className="flex-1 cursor-pointer text-sm leading-snug text-[var(--text-primary)]"
            >
              {t.sync.syncLeaveLabel}
            </label>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={clientIdInputId}
              className="block text-xs font-semibold leading-snug text-[var(--text-secondary)]"
            >
              {t.settings.clientIdLabel}
            </label>
            <input
              id={clientIdInputId}
              name="googleClientIdOverride"
              type="text"
              value={clientIdDraft}
              onChange={(event) => setClientIdDraft(event.target.value)}
              onBlur={commitClientId}
              placeholder={t.sync.clientIdPlaceholder}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby={envClientId ? envNoteId : undefined}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {envClientId && (
              <p
                id={envNoteId}
                className="text-xs leading-snug text-[var(--text-muted)]"
              >
                {settings.language === 'th'
                  ? 'กำหนด VITE_GOOGLE_CLIENT_ID ไว้แล้วในสภาพแวดล้อม (เว้นว่างเพื่อใช้ค่าเริ่มต้น)'
                  : 'VITE_GOOGLE_CLIENT_ID is already configured in the environment (leave blank to use default).'}
              </p>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold leading-snug text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
            >
              {t.common.save}
            </button>
          </div>
        </form>

        {/* Danger Zone */}
        <section
          aria-labelledby={dangerHeadingId}
          className="space-y-3 rounded-xl border border-rose-300/80 bg-rose-50/50 p-4 dark:border-rose-500/35 dark:bg-rose-500/10"
        >
          <div className="flex items-center gap-2 text-sm font-semibold leading-snug text-rose-900 dark:text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h3 id={dangerHeadingId}>{t.settings.dangerZoneTitle}</h3>
          </div>

          {!pendingDanger ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPendingDanger('clearMonth')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-rose-300 bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-semibold leading-snug text-rose-800 transition-colors hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-200 dark:hover:bg-rose-500/20"
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.settings.clearMonthButton}</span>
              </button>

              <button
                type="button"
                onClick={() => setPendingDanger('resetAll')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-rose-700 bg-rose-700 px-3.5 py-2 text-sm font-semibold leading-snug text-white transition-colors hover:bg-rose-800 dark:border-rose-500 dark:bg-rose-700 dark:hover:bg-rose-600"
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.settings.resetAllButton}</span>
              </button>
            </div>
          ) : (
            <div
              role="group"
              aria-labelledby={dangerHeadingId}
              className="space-y-3 rounded-xl border border-rose-400 bg-[var(--bg-surface)] p-3.5 dark:border-rose-500/60"
            >
              <div className="space-y-1">
                <p className="text-sm font-semibold leading-snug text-[var(--text-primary)]">
                  {pendingDanger === 'clearMonth'
                    ? `${t.settings.clearMonthConfirmTitle} (${monthTitle})`
                    : t.settings.resetAllConfirmTitle}
                </p>
                <p className="text-xs leading-snug text-[var(--text-secondary)]">
                  {pendingDanger === 'clearMonth'
                    ? t.settings.clearMonthConfirmDesc
                    : t.settings.resetAllConfirmDesc}
                </p>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  ref={cancelConfirmBtnRef}
                  type="button"
                  autoFocus
                  onClick={() => setPendingDanger(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold leading-snug text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  {t.settings.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDanger}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold leading-snug text-white hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500"
                >
                  {t.settings.confirm}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </ModalDialog>
  );
}
