import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { formatMonthYear, getTranslations } from '../i18n/translations';
import type { GoogleUser, Language } from '../types/schedule';

export interface HeaderProps {
  year: number;
  month: number;
  language: Language;
  resolvedTheme?: 'light' | 'dark';
  googleUser?: GoogleUser | null;
  isSyncing?: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onGoToToday: () => void;
  onLanguageChange: (language: Language) => void;
  onToggleTheme?: () => void;
  onOpenSync: () => void;
  onOpenExport: () => void;
  onOpenSettings: () => void;
}

export function Header({
  year,
  month,
  language,
  resolvedTheme = 'light',
  googleUser = null,
  isSyncing = false,
  onPrevMonth,
  onNextMonth,
  onGoToToday,
  onLanguageChange,
  onToggleTheme,
  onOpenSync,
  onOpenExport,
  onOpenSettings,
}: HeaderProps) {
  const t = getTranslations(language);
  const monthYearLabel = formatMonthYear(year, month, language);
  const isConnected = Boolean(googleUser);

  const syncAriaLabel =
    isConnected && googleUser
      ? `${t.nav.sync} (${t.sync.connectedAs} ${googleUser.email})`
      : t.nav.sync;

  const themeAriaLabel =
    resolvedTheme === 'dark' ? t.nav.switchToLight : t.nav.switchToDark;

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md print:static print:border-b print:bg-white print:backdrop-blur-none">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-2 sm:flex-nowrap sm:gap-3 sm:px-5 sm:py-2.5">
        {/* Brand (Row 1 Left on mobile, Left on desktop) */}
        <div className="order-1 flex min-w-0 flex-1 items-center gap-2 sm:flex-initial sm:shrink-0">
          <div
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-text)] shadow-xs sm:h-9 sm:w-9"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-4 w-4 sm:h-5 sm:w-5"
              aria-hidden="true"
            >
              <rect
                x="3"
                y="4.5"
                width="18"
                height="16.5"
                rx="3"
                stroke="currentColor"
                strokeWidth="1.9"
              />
              <path
                d="M8 2.75v3.25M16 2.75v3.25M3.5 9.25h17"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              <path
                d="M12 12.25v5.5M9.25 15h5.5"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <h1 className="truncate text-sm font-bold leading-snug tracking-tight text-[var(--text-primary)] sm:text-base lg:text-lg">
            {t.appTitle}
          </h1>
        </div>

        {/* Utility Controls (Row 1 Right on mobile, Right on desktop — single DOM instance) */}
        <div className="order-2 flex shrink-0 items-center gap-0.5 sm:order-3 sm:gap-1 print:hidden">
          {/* Quick Theme toggle shown on sm:+ desktop only; mobile uses Settings */}
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={themeAriaLabel}
              className="hidden min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] sm:inline-flex"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4.5 w-4.5" aria-hidden="true" />
              ) : (
                <Moon className="h-4.5 w-4.5" aria-hidden="true" />
              )}
            </button>
          )}

          {/* Google Sync */}
          <button
            type="button"
            onClick={onOpenSync}
            aria-label={syncAriaLabel}
            className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold leading-snug text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] sm:min-h-[38px] sm:min-w-[38px] sm:px-2 xl:px-2.5"
          >
            <span className="relative inline-flex items-center justify-center">
              {googleUser?.picture ? (
                <img
                  src={googleUser.picture}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="h-6 w-6 rounded-full border border-[var(--border-strong)] object-cover sm:h-5 sm:w-5"
                />
              ) : (
                <Cloud className="h-5 w-5 sm:h-4.5 sm:w-4.5" aria-hidden="true" />
              )}
              {isConnected && (
                <span
                  aria-hidden="true"
                  className={`absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-surface)] sm:h-2 sm:w-2 sm:border ${
                    isSyncing ? 'animate-pulse bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
              )}
            </span>
            <span className="hidden xl:inline">{t.nav.sync}</span>
          </button>

          {/* Export */}
          <button
            type="button"
            onClick={onOpenExport}
            aria-label={t.nav.export}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold leading-snug text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] sm:min-h-[38px] sm:min-w-[38px] sm:px-2 xl:px-2.5"
          >
            <Download className="h-5 w-5 sm:h-4.5 sm:w-4.5" aria-hidden="true" />
            <span className="hidden xl:inline">{t.nav.export}</span>
          </button>

          {/* Settings */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={t.nav.settings}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] sm:min-h-[38px] sm:min-w-[38px]"
          >
            <Settings className="h-5 w-5 sm:h-4.5 sm:w-4.5" aria-hidden="true" />
          </button>

          {/* Bilingual EN / TH segmented pill toggle (WCAG 3.1.2 lang attributes) */}
          <div
            role="group"
            aria-label={t.nav.switchLanguage}
            className="ml-0.5 inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-0.5 sm:ml-1"
          >
            <button
              type="button"
              lang="en"
              aria-pressed={language === 'en'}
              onClick={() => onLanguageChange('en')}
              className={`inline-flex min-h-[40px] min-w-[32px] items-center justify-center rounded-lg px-1.5 text-xs font-bold leading-snug transition-colors sm:min-h-[32px] sm:min-w-[34px] sm:px-2 ${
                language === 'en'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              lang="th"
              aria-pressed={language === 'th'}
              onClick={() => onLanguageChange('th')}
              className={`inline-flex min-h-[40px] min-w-[32px] items-center justify-center rounded-lg px-1.5 text-xs font-bold leading-snug transition-colors sm:min-h-[32px] sm:min-w-[34px] sm:px-2 ${
                language === 'th'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              ไทย
            </button>
          </div>
        </div>

        {/* Month & Year Navigation + Today (Row 2 full-width on mobile, Center on desktop) */}
        <div className="order-3 flex basis-full items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-1.5 sm:order-2 sm:basis-auto sm:justify-center sm:border-t-0 sm:pt-0 print:order-2 print:basis-auto print:border-t-0 print:pt-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrevMonth}
              aria-label={t.nav.prevMonth}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] sm:min-h-[38px] sm:min-w-[38px] print:hidden"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>

            <h2 className="tabular-nums min-w-[144px] text-center text-base font-bold leading-snug tracking-tight text-[var(--text-primary)] sm:min-w-[168px] sm:text-lg">
              {monthYearLabel}
            </h2>

            <button
              type="button"
              onClick={onNextMonth}
              aria-label={t.nav.nextMonth}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] sm:min-h-[38px] sm:min-w-[38px] print:hidden"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={onGoToToday}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold leading-snug text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)] sm:min-h-[36px] sm:px-3 print:hidden"
          >
            {t.nav.today}
          </button>
        </div>
      </div>
    </header>
  );
}
