import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  CloudDownload,
  Download,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type {
  DaySchedule,
  Language,
  RestorePreview,
  ScheduleSettings,
  SyncResult,
  SyncSettings,
  TargetCalendarMode,
} from '../types/schedule';
import { formatMonthYear, getTranslations } from '../i18n/translations';
import {
  GoogleAuthError,
  getConfiguredClientId,
  hasRequiredScopes,
  isSessionValid,
  requestGoogleSignIn,
  revokeGoogleSession,
  type GoogleAuthSession,
} from '../services/googleAuth';
import {
  GoogleCalendarApiError,
  ensureDedicatedCalendar,
  fetchMonthRestorePreview,
  syncMonthToGoogleCalendar,
} from '../services/googleCalendar';
import { ModalDialog } from './ModalDialog';

export interface GoogleSyncDialogProps {
  open: boolean;
  onClose: () => void;
  session: GoogleAuthSession | null;
  onSessionChange: (session: GoogleAuthSession | null) => void;
  year: number;
  month: number;
  days: Record<string, DaySchedule>;
  settings: ScheduleSettings;
  lang: Language;
  onUpdateSyncSettings: (partial: Partial<SyncSettings>) => void;
  onRestoreMonthDays: (
    year: number,
    month: number,
    incomingDays: Record<string, DaySchedule>,
    mode: 'merge' | 'replace',
  ) => number;
  onOpenExportIcs: () => void;
  onNotify?: (message: string) => void;
}

function getAccountIdentifier(session: GoogleAuthSession): string {
  return session.user.sub || session.user.email;
}

function formatSyncTimestamp(iso: string | null, lang: Language): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const locale = lang === 'th' ? 'th-TH-u-ca-buddhist' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function GoogleSyncDialog({
  open,
  onClose,
  session,
  onSessionChange,
  year,
  month,
  days,
  settings,
  lang,
  onUpdateSyncSettings,
  onRestoreMonthDays,
  onOpenExportIcs,
  onNotify,
}: GoogleSyncDialogProps) {
  const t = getTranslations(lang);
  const clientIdInputId = useId();
  const syncLeaveCheckboxId = useId();
  const dedicatedRadioId = useId();
  const primaryRadioId = useId();

  const clientId = getConfiguredClientId(settings.sync.googleClientIdOverride);
  const monthTitle = formatMonthYear(year, month, lang);
  const originHint =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';

  const [clientIdDraft, setClientIdDraft] = useState(settings.sync.googleClientIdOverride);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [restorePreview, setRestorePreview] = useState<RestorePreview | null>(null);
  const [restoreEmptyNotice, setRestoreEmptyNotice] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);

  const busyLockRef = useRef(false);

  useEffect(() => {
    if (open) {
      setClientIdDraft(settings.sync.googleClientIdOverride);
      setErrorMessage(null);
      setRestoreEmptyNotice(false);
    } else {
      setStatusMessage('');
      setRestorePreview(null);
      setProgress(null);
    }
  }, [open, settings.sync.googleClientIdOverride]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [session?.user.picture]);

  useEffect(() => {
    setRestorePreview(null);
    setRestoreEmptyNotice(false);
    setSyncResult(null);
  }, [year, month]);

  const mapErrorToMessage = (err: unknown): string => {
    if (err instanceof GoogleAuthError) {
      switch (err.code) {
        case 'popup_closed':
          return t.sync.errors.popupClosed;
        case 'popup_blocked':
          return t.sync.errors.popupBlocked;
        case 'missing_scopes':
          return t.sync.errors.missingScopes;
        case 'script_load_failed':
          return t.sync.errors.scriptLoadFailed;
        case 'no_client_id':
          return t.sync.clientIdMissing;
        case 'oauth_error':
        default:
          return t.sync.errors.oauthError;
      }
    }
    if (err instanceof GoogleCalendarApiError) {
      if (err.status === 401) {
        return t.sync.errors.oauthError;
      }
      return err.message || t.sync.errors.generic;
    }
    if (err instanceof TypeError) {
      return t.sync.errors.networkError;
    }
    return t.sync.errors.generic;
  };

  const announceError = (err: unknown) => {
    const msg = mapErrorToMessage(err);
    setErrorMessage(msg);
    setStatusMessage(msg);
  };

  const handleSaveClientId = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = clientIdDraft.trim();
    if (!trimmed) {
      setErrorMessage(t.sync.clientIdMissing);
      setStatusMessage(t.sync.clientIdMissing);
      return;
    }
    setErrorMessage(null);
    onUpdateSyncSettings({ googleClientIdOverride: trimmed });
    setStatusMessage(t.sync.clientIdSaved);
  };

  const handleSignIn = async (includePrimaryScope?: boolean) => {
    if (!clientId || isSigningIn || busyLockRef.current) return;
    setErrorMessage(null);
    setIsSigningIn(true);
    setStatusMessage(t.sync.signingIn);

    try {
      const nextSession = await requestGoogleSignIn({
        clientId,
        includePrimaryScope:
          includePrimaryScope ?? settings.sync.targetCalendarMode === 'primary',
      });
      const nextAccount = getAccountIdentifier(nextSession);
      if (
        settings.sync.dedicatedCalendarAccount &&
        settings.sync.dedicatedCalendarAccount !== nextAccount
      ) {
        onUpdateSyncSettings({
          dedicatedCalendarId: null,
          dedicatedCalendarAccount: null,
        });
      }
      onSessionChange(nextSession);
      setStatusMessage(`${t.sync.connectedAs} ${nextSession.user.email}`);
    } catch (err) {
      announceError(err);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    if (!session || isSigningOut || isSyncing || isRestoring) return;
    setIsSigningOut(true);
    setErrorMessage(null);
    try {
      await revokeGoogleSession(session.accessToken);
    } finally {
      onSessionChange(null);
      onUpdateSyncSettings({
        dedicatedCalendarId: null,
        dedicatedCalendarAccount: null,
      });
      setSyncResult(null);
      setRestorePreview(null);
      setRestoreEmptyNotice(false);
      setProgress(null);
      setIsSigningOut(false);
      setStatusMessage(t.sync.notConnected);
    }
  };

  const handleTargetModeChange = async (mode: TargetCalendarMode) => {
    if (isSyncing || isRestoring || isSigningIn) return;
    setErrorMessage(null);
    setRestorePreview(null);
    setRestoreEmptyNotice(false);

    if (mode === 'primary' && session && !hasRequiredScopes(session, true)) {
      setIsSigningIn(true);
      setStatusMessage(t.sync.signingIn);
      try {
        const upgraded = await requestGoogleSignIn({
          clientId,
          includePrimaryScope: true,
          prompt: 'consent',
        });
        onSessionChange(upgraded);
        onUpdateSyncSettings({ targetCalendarMode: 'primary' });
        setStatusMessage(t.sync.primaryOption);
      } catch (err) {
        announceError(err);
      } finally {
        setIsSigningIn(false);
      }
      return;
    }

    onUpdateSyncSettings({ targetCalendarMode: mode });
  };

  const ensureReadySession = async (
    includePrimaryScope: boolean,
    forceReauth = false,
  ): Promise<GoogleAuthSession> => {
    if (
      !forceReauth &&
      session &&
      isSessionValid(session) &&
      hasRequiredScopes(session, includePrimaryScope)
    ) {
      return session;
    }

    const needsConsent = !session || !hasRequiredScopes(session, includePrimaryScope);
    const refreshed = await requestGoogleSignIn({
      clientId,
      includePrimaryScope,
      prompt: needsConsent ? 'consent' : '',
    });

    const nextAccount = getAccountIdentifier(refreshed);
    if (
      settings.sync.dedicatedCalendarAccount &&
      settings.sync.dedicatedCalendarAccount !== nextAccount
    ) {
      onUpdateSyncSettings({
        dedicatedCalendarId: null,
        dedicatedCalendarAccount: null,
      });
    }

    onSessionChange(refreshed);
    return refreshed;
  };

  const resolveCalendarTarget = async (
    activeSession: GoogleAuthSession,
  ): Promise<{ calendarId: string; calendarName: string; accountId: string }> => {
    const accountId = getAccountIdentifier(activeSession);
    if (settings.sync.targetCalendarMode === 'primary') {
      return {
        calendarId: 'primary',
        calendarName: t.sync.primaryOption,
        accountId,
      };
    }

    const savedIdForAccount =
      settings.sync.dedicatedCalendarAccount === accountId
        ? settings.sync.dedicatedCalendarId
        : null;

    const ensured = await ensureDedicatedCalendar({
      accessToken: activeSession.accessToken,
      calendarName: settings.sync.dedicatedCalendarName,
      savedCalendarId: savedIdForAccount,
    });

    return {
      calendarId: ensured.calendarId,
      calendarName: ensured.calendarName,
      accountId,
    };
  };

  const runWithSingleAuthRetry = async <T,>(
    includePrimaryScope: boolean,
    operation: (activeSession: GoogleAuthSession) => Promise<T>,
  ): Promise<{ data: T; activeSession: GoogleAuthSession }> => {
    let activeSession = await ensureReadySession(includePrimaryScope, false);
    try {
      const data = await operation(activeSession);
      return { data, activeSession };
    } catch (err) {
      if (err instanceof GoogleCalendarApiError && err.status === 401) {
        activeSession = await ensureReadySession(includePrimaryScope, true);
        const data = await operation(activeSession);
        return { data, activeSession };
      }
      throw err;
    }
  };

  const handleSyncMonth = async () => {
    if (!session || !clientId || busyLockRef.current || isSyncing || isRestoring) return;
    busyLockRef.current = true;
    setIsSyncing(true);
    setErrorMessage(null);
    setSyncResult(null);
    setRestorePreview(null);
    setRestoreEmptyNotice(false);
    setProgress({ done: 0, total: 0 });
    setStatusMessage(t.sync.syncing);

    const includePrimary = settings.sync.targetCalendarMode === 'primary';

    try {
      const { data } = await runWithSingleAuthRetry(includePrimary, async (activeSession) => {
        const target = await resolveCalendarTarget(activeSession);
        const result = await syncMonthToGoogleCalendar({
          accessToken: activeSession.accessToken,
          calendarId: target.calendarId,
          calendarName: target.calendarName,
          year,
          month,
          days,
          syncSettings: settings.sync,
          lang,
          onProgress: (done, total) => {
            setProgress({ done, total });
          },
        });
        return { result, target };
      });

      const syncedAt = new Date().toISOString();
      if (settings.sync.targetCalendarMode === 'dedicated') {
        onUpdateSyncSettings({
          dedicatedCalendarId: data.target.calendarId,
          dedicatedCalendarAccount: data.target.accountId,
          lastSyncedAt: syncedAt,
        });
      } else {
        onUpdateSyncSettings({ lastSyncedAt: syncedAt });
      }

      setSyncResult(data.result);
      const summaryMsg = t.toast.syncSummary(
        data.result.created,
        data.result.updated,
        data.result.deleted,
        data.result.failed,
      );
      setStatusMessage(summaryMsg);
      onNotify?.(summaryMsg);
    } catch (err) {
      announceError(err);
    } finally {
      busyLockRef.current = false;
      setIsSyncing(false);
    }
  };

  const handleFetchRestore = async () => {
    if (!session || !clientId || busyLockRef.current || isSyncing || isRestoring) return;
    busyLockRef.current = true;
    setIsRestoring(true);
    setErrorMessage(null);
    setRestorePreview(null);
    setRestoreEmptyNotice(false);
    setStatusMessage(t.sync.restoring);

    const includePrimary = settings.sync.targetCalendarMode === 'primary';

    try {
      const { data } = await runWithSingleAuthRetry(includePrimary, async (activeSession) => {
        const target = await resolveCalendarTarget(activeSession);
        const preview = await fetchMonthRestorePreview({
          accessToken: activeSession.accessToken,
          calendarId: target.calendarId,
          calendarName: target.calendarName,
          year,
          month,
        });
        return { preview, target };
      });

      if (settings.sync.targetCalendarMode === 'dedicated') {
        onUpdateSyncSettings({
          dedicatedCalendarId: data.target.calendarId,
          dedicatedCalendarAccount: data.target.accountId,
        });
      }

      if (data.preview.dayCount === 0) {
        setRestoreEmptyNotice(true);
        setStatusMessage(t.sync.restoreEmpty);
      } else {
        setRestorePreview(data.preview);
        setStatusMessage(
          t.sync.restorePreviewSummary(
            data.preview.dayCount,
            data.preview.shiftCount,
            data.preview.leaveCount,
          ),
        );
      }
    } catch (err) {
      announceError(err);
    } finally {
      busyLockRef.current = false;
      setIsRestoring(false);
    }
  };

  const handleApplyRestore = (mode: 'merge' | 'replace') => {
    if (!restorePreview) return;
    const restoredCount = onRestoreMonthDays(year, month, restorePreview.days, mode);
    setRestorePreview(null);
    const msg = t.toast.restoredDays(restoredCount);
    setStatusMessage(msg);
    onNotify?.(msg);
  };

  const handleJumpToIcs = () => {
    onClose();
    onOpenExportIcs();
  };

  const formattedLastSynced = formatSyncTimestamp(settings.sync.lastSyncedAt, lang);
  const userInitial = (session?.user.name || session?.user.email || '?').charAt(0).toUpperCase();

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t.sync.title}
      variant="modal"
      statusMessage={statusMessage}
      closeLabel={t.common.close}
    >
      <div className="space-y-4">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm leading-snug text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* STATE A: No Client ID configured */}
        {!clientId && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold leading-snug text-[var(--text-primary)]">
                <KeyRound className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <h3>{t.sync.setupGuideTitle}</h3>
              </div>

              <ol className="mt-2.5 list-decimal space-y-2 pl-5 text-xs leading-snug text-[var(--text-secondary)]">
                {t.sync.setupSteps.map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>

              {originHint && (
                <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs leading-snug text-[var(--text-muted)]">
                  <span>{lang === 'th' ? 'URL ของเว็บนี้: ' : 'Origin: '}</span>
                  <code className="font-mono font-semibold text-[var(--text-primary)] select-all">
                    {originHint}
                  </code>
                </div>
              )}
            </div>

            <form onSubmit={handleSaveClientId} className="space-y-2.5">
              <label
                htmlFor={clientIdInputId}
                className="block text-sm font-semibold leading-snug text-[var(--text-secondary)]"
              >
                {t.sync.clientIdLabel}
              </label>
              <input
                id={clientIdInputId}
                name="googleClientId"
                type="text"
                value={clientIdDraft}
                onChange={(event) => {
                  setClientIdDraft(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder={t.sync.clientIdPlaceholder}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="done"
                className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold leading-snug text-[var(--accent-primary-text)] transition-colors hover:bg-[var(--accent-primary-hover)]"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{t.sync.saveClientId}</span>
              </button>
            </form>

            <div className="border-t border-[var(--border-subtle)] pt-3">
              <button
                type="button"
                onClick={handleJumpToIcs}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium leading-snug text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
              >
                <Download className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>{t.export.icsMonth}</span>
              </button>
            </div>
          </div>
        )}

        {/* STATE B: Client ID configured, not signed in */}
        {clientId && !session && (
          <div className="space-y-4">
            <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4 text-sm leading-snug text-[var(--text-secondary)]">
              <div className="flex items-start gap-2.5">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                <p>{t.sync.dedicatedDescription}</p>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                <p>{t.sync.privacyNote}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={isSigningIn}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold leading-snug text-[var(--accent-primary-text)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              <span>{isSigningIn ? t.sync.signingIn : t.sync.signIn}</span>
            </button>

            <div className="flex items-center justify-center pt-1">
              <button
                type="button"
                onClick={handleJumpToIcs}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium leading-snug text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.export.icsMonth}</span>
              </button>
            </div>
          </div>
        )}

        {/* STATE C: Signed in */}
        {clientId && session && (
          <div className="space-y-4">
            {/* Connected Account Card */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
              <div className="flex min-w-0 items-center gap-3">
                {session.user.picture && !avatarFailed ? (
                  <img
                    src={session.user.picture}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="h-10 w-10 shrink-0 rounded-full border border-[var(--border-subtle)] object-cover"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-sm font-bold text-[var(--accent-primary-text)]"
                  >
                    {userInitial}
                  </span>
                )}

                <div className="min-w-0">
                  <p className="text-xs leading-snug text-[var(--text-muted)]">
                    {t.sync.connectedAs}
                  </p>
                  {session.user.name && (
                    <p className="truncate text-sm font-semibold leading-snug text-[var(--text-primary)]">
                      {session.user.name}
                    </p>
                  )}
                  <p className="truncate text-xs leading-snug text-[var(--text-secondary)]">
                    {session.user.email}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={isSigningOut || isSyncing || isRestoring}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold leading-snug text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{t.sync.signOut}</span>
              </button>
            </div>

            {/* Target Calendar Selector */}
            <fieldset className="space-y-2" disabled={isSyncing || isRestoring || isSigningIn}>
              <legend className="text-sm font-semibold leading-snug text-[var(--text-secondary)]">
                {t.sync.targetCalendarLabel}
              </legend>

              <div className="space-y-2">
                <div
                  className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                    settings.sync.targetCalendarMode === 'dedicated'
                      ? 'border-[var(--accent-primary)] bg-[var(--shift-evening-bg)]/45'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <input
                    id={dedicatedRadioId}
                    type="radio"
                    name="targetCalendarMode"
                    value="dedicated"
                    checked={settings.sync.targetCalendarMode === 'dedicated'}
                    onChange={() => void handleTargetModeChange('dedicated')}
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
                  />
                  <label htmlFor={dedicatedRadioId} className="min-w-0 flex-1 cursor-pointer">
                    <span className="block text-sm font-semibold leading-snug text-[var(--text-primary)]">
                      {t.sync.dedicatedOption}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">
                      {t.sync.dedicatedDescription} ({settings.sync.dedicatedCalendarName})
                    </span>
                  </label>
                </div>

                <div
                  className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                    settings.sync.targetCalendarMode === 'primary'
                      ? 'border-[var(--accent-primary)] bg-[var(--shift-evening-bg)]/45'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <input
                    id={primaryRadioId}
                    type="radio"
                    name="targetCalendarMode"
                    value="primary"
                    checked={settings.sync.targetCalendarMode === 'primary'}
                    onChange={() => void handleTargetModeChange('primary')}
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
                  />
                  <label htmlFor={primaryRadioId} className="min-w-0 flex-1 cursor-pointer">
                    <span className="block text-sm font-semibold leading-snug text-[var(--text-primary)]">
                      {t.sync.primaryOption}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">
                      {t.sync.primaryDescription}
                    </span>
                  </label>
                </div>
              </div>
            </fieldset>

            {/* Sync Leave Toggle */}
            <div className="flex min-h-[44px] items-center gap-3 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2">
              <input
                id={syncLeaveCheckboxId}
                type="checkbox"
                checked={settings.sync.syncLeaveEvents}
                disabled={isSyncing || isRestoring}
                onChange={(event) =>
                  onUpdateSyncSettings({ syncLeaveEvents: event.target.checked })
                }
                className="h-5 w-5 shrink-0 rounded accent-[var(--accent-primary)]"
              />
              <label
                htmlFor={syncLeaveCheckboxId}
                className="flex-1 cursor-pointer text-sm leading-snug text-[var(--text-primary)]"
              >
                {t.sync.syncLeaveLabel}
              </label>
            </div>

            {/* Active Month & Last Synced Meta */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs leading-snug text-[var(--text-muted)]">
              <span className="font-semibold text-[var(--text-secondary)]">{monthTitle}</span>
              <span>
                {t.sync.lastSynced}: {formattedLastSynced ?? t.sync.neverSynced}
              </span>
            </div>

            {/* Primary Actions: Sync & Restore */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void handleSyncMonth()}
                disabled={isSyncing || isRestoring || isSigningIn}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold leading-snug text-[var(--accent-primary-text)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isSyncing ? t.sync.syncing : t.sync.syncMonthButton}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleFetchRestore()}
                disabled={isSyncing || isRestoring || isSigningIn}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-semibold leading-snug text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <CloudDownload className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>{isRestoring ? t.sync.restoring : t.sync.restoreButton}</span>
              </button>
            </div>

            {/* Live Sync Progress */}
            {isSyncing && progress && progress.total > 0 && (
              <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
                <div className="flex items-center justify-between text-xs font-medium leading-snug text-[var(--text-secondary)]">
                  <span>{t.sync.syncProgress(progress.done, progress.total)}</span>
                  <span className="tabular-nums">
                    {Math.round((progress.done / progress.total) * 100)}%
                  </span>
                </div>
                <progress
                  value={progress.done}
                  max={progress.total}
                  className="h-2 w-full overflow-hidden rounded-full accent-[var(--accent-primary)]"
                />
              </div>
            )}

            {/* Detailed Sync Summary Card */}
            {syncResult && (
              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold leading-snug text-[var(--text-primary)]">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  <span>{syncResult.calendarName}</span>
                </div>
                <dl className="tabular-nums grid grid-cols-2 gap-2 text-xs leading-snug sm:grid-cols-4">
                  <div className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-2">
                    <dt className="text-[var(--text-muted)]">
                      {lang === 'th' ? 'เพิ่มแล้ว' : 'Created'}
                    </dt>
                    <dd className="text-base font-bold text-[var(--text-primary)]">
                      +{syncResult.created}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-2">
                    <dt className="text-[var(--text-muted)]">
                      {lang === 'th' ? 'อัปเดต' : 'Updated'}
                    </dt>
                    <dd className="text-base font-bold text-[var(--text-primary)]">
                      {syncResult.updated}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-2">
                    <dt className="text-[var(--text-muted)]">
                      {lang === 'th' ? 'ลบแล้ว' : 'Deleted'}
                    </dt>
                    <dd className="text-base font-bold text-[var(--text-primary)]">
                      -{syncResult.deleted}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-2">
                    <dt className="text-[var(--text-muted)]">
                      {lang === 'th' ? 'คงเดิม' : 'Unchanged'}
                    </dt>
                    <dd className="text-base font-bold text-[var(--text-primary)]">
                      {syncResult.unchanged}
                    </dd>
                  </div>
                </dl>
                {syncResult.failed > 0 && (
                  <p className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold leading-snug text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
                    {lang === 'th'
                      ? `ไม่สำเร็จ: ${syncResult.failed} รายการ`
                      : `Failed: ${syncResult.failed}`}
                  </p>
                )}
              </div>
            )}

            {/* Empty Restore Notice */}
            {restoreEmptyNotice && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3 text-sm leading-snug text-[var(--text-secondary)]">
                {t.sync.restoreEmpty}
              </div>
            )}

            {/* Restore Confirmation Preview Card */}
            {restorePreview && (
              <div className="space-y-3 rounded-xl border border-[var(--accent-primary)] bg-[var(--bg-surface-muted)] p-3.5">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold leading-snug text-[var(--text-primary)]">
                    {t.sync.restorePreviewTitle} ({restorePreview.calendarName})
                  </h3>
                  <p className="text-xs leading-snug text-[var(--text-secondary)]">
                    {t.sync.restorePreviewSummary(
                      restorePreview.dayCount,
                      restorePreview.shiftCount,
                      restorePreview.leaveCount,
                    )}
                  </p>
                  <p className="text-xs leading-snug text-[var(--text-muted)]">
                    {t.sync.restoreReplaceHint}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplyRestore('merge')}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold leading-snug text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
                  >
                    {t.sync.restoreMerge}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyRestore('replace')}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-rose-400 bg-rose-50 px-3.5 py-2 text-xs font-semibold leading-snug text-rose-900 hover:bg-rose-100 dark:border-rose-500/50 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
                  >
                    {t.sync.restoreReplace}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium leading-snug text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              </div>
            )}

            <p className="flex items-start gap-2 text-xs leading-snug text-[var(--text-muted)]">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.sync.privacyNote}</span>
            </p>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
