import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Download,
  FileJson,
  Image as ImageIcon,
  Printer,
  Upload,
} from 'lucide-react';
import type { DaySchedule, Language, ScheduleStoreData } from '../types/schedule';
import { formatMonthYear, getTranslations, getWeekdayLabels } from '../i18n/translations';
import { formatYearMonthKey } from '../utils/temporal';
import { calculateMonthlyStats } from '../utils/stats';
import { downloadIcsFile, generateIcsContent } from '../utils/icsExport';
import {
  MAX_BACKUP_BYTES,
  downloadBackupJson,
  parseAndValidateBackupJson,
  type PortableBackupData,
} from '../utils/jsonBackup';
import {
  exportSchedulePng,
  renderScheduleCanvas,
  type RenderScheduleCanvasOptions,
} from '../utils/scheduleImage';
import { ModalDialog } from './ModalDialog';

export interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  store: ScheduleStoreData;
  year: number;
  month: number;
  lang: Language;
  onImportDays: (incomingDays: Record<string, DaySchedule>, mode: 'merge' | 'replace') => number;
  onNotify?: (message: string) => void;
}

interface ImportPreviewState {
  data: PortableBackupData;
  dayCount: number;
  shiftCount: number;
}

export function ExportDialog({
  open,
  onClose,
  store,
  year,
  month,
  lang,
  onImportDays,
  onNotify,
}: ExportDialogProps) {
  const t = getTranslations(lang);
  const icsHeadingId = useId();
  const imageHeadingId = useId();
  const jsonHeadingId = useId();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const renderedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isGeneratingPng, setIsGeneratingPng] = useState(false);
  const [pngError, setPngError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreviewState | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  const monthTitle = formatMonthYear(year, month, lang);
  const yearMonthKey = formatYearMonthKey(year, month);

  const buildCanvasOptions = (): RenderScheduleCanvasOptions => {
    const stats = calculateMonthlyStats(store.days, year, month);
    const weekdayLabels = getWeekdayLabels(lang, store.settings.weekStartsOn).map((w) => w.short);

    return {
      year,
      month,
      days: store.days,
      lang,
      weekStartsOn: store.settings.weekStartsOn,
      monthTitle,
      weekdayLabels,
      summary: {
        nightCount: stats.nightCount,
        dayCount: stats.dayCount,
        eveningCount: stats.eveningCount,
        otCount: stats.otCount,
        offLeaveCount: stats.offLeaveCount,
        totalHours: stats.totalHours,
      },
      labels: {
        night: t.shiftLabels.night,
        day: t.shiftLabels.day,
        evening: t.shiftLabels.evening,
        nightShort: t.shiftCodes.night,
        dayShort: t.shiftCodes.day,
        eveningShort: t.shiftCodes.evening,
        ot: t.otShort,
        off: t.summary.off,
        hours: t.summary.hoursUnit,
        leaveLabels: { ...t.leaveLabels },
        footer: t.export.imageFooter,
        notesHeading: lang === 'th' ? 'บันทึกประจำเดือนนี้' : 'Notes This Month',
      },
    };
  };

  useEffect(() => {
    if (!open) {
      setStatusMessage('');
      setImportPreview(null);
      setImportError(null);
      setPngError(null);
      renderedCanvasRef.current = null;
      setPreviewUrl(null);
      return;
    }

    let cancelled = false;
    setIsGeneratingPng(true);
    setPngError(null);

    const generatePreview = async () => {
      try {
        const canvas = await renderScheduleCanvas(buildCanvasOptions());
        if (cancelled) return;
        renderedCanvasRef.current = canvas;
        try {
          setPreviewUrl(canvas.toDataURL('image/png'));
        } catch {
          setPreviewUrl(null);
        }
      } catch {
        if (!cancelled) {
          renderedCanvasRef.current = null;
          setPreviewUrl(null);
        }
      } finally {
        if (!cancelled) {
          setIsGeneratingPng(false);
        }
      }
    };

    void generatePreview();

    return () => {
      cancelled = true;
    };
    // Re-render preview when modal opens or visible month/data/lang/weekStart changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, year, month, lang, store.days, store.settings.weekStartsOn]);

  const handleDownloadIcs = (scope: 'month' | 'all') => {
    const content = generateIcsContent({
      days: store.days,
      scope: scope === 'month' ? { type: 'month', year, month } : { type: 'all' },
      lang,
      tagPrefix: store.settings.sync.eventTagPrefix,
      includeLeaveEvents: store.settings.sync.syncLeaveEvents,
      calendarName: store.settings.sync.dedicatedCalendarName,
    });

    const filename =
      scope === 'month'
        ? `nurse-schedule-${yearMonthKey}.ics`
        : 'nurse-schedule-all.ics';

    downloadIcsFile(content, filename);
    setStatusMessage(t.toast.icsDownloaded);
    onNotify?.(t.toast.icsDownloaded);
  };

  const handleExportPng = async () => {
    if (isGeneratingPng) return;
    setIsGeneratingPng(true);
    setPngError(null);

    try {
      const canvas =
        renderedCanvasRef.current ?? (await renderScheduleCanvas(buildCanvasOptions()));
      renderedCanvasRef.current = canvas;
      const outcome = await exportSchedulePng(
        canvas,
        `nurse-schedule-${yearMonthKey}.png`,
        `${t.appShortTitle} - ${monthTitle}`,
      );
      const message = outcome === 'shared' ? t.toast.pngShared : t.toast.pngSaved;
      setStatusMessage(message);
      onNotify?.(message);
    } catch {
      setPngError(t.export.errors.pngFailed);
      setStatusMessage(t.export.errors.pngFailed);
    } finally {
      setIsGeneratingPng(false);
    }
  };

  const handlePrint = () => {
    onClose();
    if (typeof window !== 'undefined') {
      const raf = window.requestAnimationFrame?.bind(window);
      if (raf) {
        raf(() => {
          raf(() => {
            window.print();
          });
        });
      } else {
        setTimeout(() => {
          window.print();
        }, 50);
      }
    }
  };

  const handleDownloadJson = () => {
    downloadBackupJson(store);
    setStatusMessage(t.toast.jsonDownloaded);
    onNotify?.(t.toast.jsonDownloaded);
  };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input so re-selecting the same file still triggers onChange
    event.target.value = '';
    if (!file) return;

    setImportError(null);
    setImportPreview(null);

    if (file.size > MAX_BACKUP_BYTES) {
      setImportError(t.export.errors.tooLarge);
      setStatusMessage(t.export.errors.tooLarge);
      return;
    }

    try {
      const rawText = await file.text();
      const parsed = parseAndValidateBackupJson(rawText);
      if (!parsed.ok) {
        const errorText =
          parsed.error === 'too_large'
            ? t.export.errors.tooLarge
            : parsed.error === 'invalid_json'
              ? t.export.errors.invalidJson
              : t.export.errors.invalidSchema;
        setImportError(errorText);
        setStatusMessage(errorText);
        return;
      }

      setImportPreview({
        data: parsed.data,
        dayCount: parsed.dayCount,
        shiftCount: parsed.shiftCount,
      });
      setStatusMessage(t.export.importPreviewSummary(parsed.dayCount, parsed.shiftCount));
    } catch {
      setImportError(t.export.errors.invalidJson);
      setStatusMessage(t.export.errors.invalidJson);
    }
  };

  const handleConfirmImport = (mode: 'merge' | 'replace') => {
    if (!importPreview) return;
    const count = onImportDays(importPreview.data.days, mode);
    setImportPreview(null);
    setImportError(null);
    const msg = t.toast.importedDays(count);
    setStatusMessage(msg);
    onNotify?.(msg);
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t.export.title}
      variant="modal"
      statusMessage={statusMessage}
      closeLabel={t.common.close}
    >
      <div className="space-y-5">
        {/* Section 1: Calendar File (.ics) */}
        <section
          aria-labelledby={icsHeadingId}
          className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-4"
        >
          <div className="flex items-start gap-2.5">
            <CalendarDays
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <div>
              <h3
                id={icsHeadingId}
                className="text-sm font-semibold leading-snug text-[var(--text-primary)]"
              >
                {t.export.icsSectionTitle}
              </h3>
              <p className="mt-0.5 text-xs leading-snug text-[var(--text-muted)]">
                {t.export.icsDescription}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleDownloadIcs('month')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-sm font-semibold leading-snug text-[var(--accent-primary-text)] transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.export.icsMonth}</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadIcs('all')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-semibold leading-snug text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
            >
              <Download className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{t.export.icsAll}</span>
            </button>
          </div>
        </section>

        {/* Section 2: Shareable Schedule Image (PNG) & Print / Save as PDF */}
        <section
          aria-labelledby={imageHeadingId}
          className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-4"
        >
          <div className="flex items-start gap-2.5">
            <ImageIcon
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <div>
              <h3
                id={imageHeadingId}
                className="text-sm font-semibold leading-snug text-[var(--text-primary)]"
              >
                {t.export.imageSectionTitle}
              </h3>
              <p className="mt-0.5 text-xs leading-snug text-[var(--text-muted)]">
                {t.export.imageDescription}
              </p>
            </div>
          </div>

          {previewUrl && (
            <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-white">
              <img
                src={previewUrl}
                alt={`${t.appShortTitle} — ${monthTitle}`}
                className="block max-h-52 w-full object-contain"
              />
            </div>
          )}

          {pngError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs leading-snug text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{pngError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void handleExportPng()}
              disabled={isGeneratingPng}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-sm font-semibold leading-snug text-[var(--accent-primary-text)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <ImageIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isGeneratingPng ? t.export.generatingPng : t.export.downloadPng}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-semibold leading-snug text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
            >
              <Printer className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{t.export.printSchedule}</span>
            </button>
          </div>
        </section>

        {/* Section 3: JSON Backup & Restore */}
        <section
          aria-labelledby={jsonHeadingId}
          className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-4"
        >
          <div className="flex items-start gap-2.5">
            <FileJson
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <div>
              <h3
                id={jsonHeadingId}
                className="text-sm font-semibold leading-snug text-[var(--text-primary)]"
              >
                {t.export.jsonSectionTitle}
              </h3>
              <p className="mt-0.5 text-xs leading-snug text-[var(--text-muted)]">
                {t.export.jsonDescription}
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(event) => void handleFileSelected(event)}
            tabIndex={-1}
            aria-hidden="true"
            className="visually-hidden"
          />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-semibold leading-snug text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
            >
              <Download className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{t.export.downloadJson}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-semibold leading-snug text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
            >
              <Upload className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{t.export.importJson}</span>
            </button>
          </div>

          {importError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs leading-snug text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{importError}</span>
            </div>
          )}

          {importPreview && (
            <div className="space-y-3 rounded-xl border border-[var(--accent-primary)] bg-[var(--bg-surface)] p-3.5">
              <div>
                <h4 className="text-sm font-semibold leading-snug text-[var(--text-primary)]">
                  {t.export.importPreviewTitle}
                </h4>
                <p className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
                  {t.export.importPreviewSummary(importPreview.dayCount, importPreview.shiftCount)}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleConfirmImport('merge')}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold leading-snug text-[var(--accent-primary-text)] hover:bg-[var(--accent-primary-hover)]"
                >
                  {t.export.importMerge}
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmImport('replace')}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-rose-400 bg-rose-50 px-3.5 py-2 text-xs font-semibold leading-snug text-rose-900 hover:bg-rose-100 dark:border-rose-500/50 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
                >
                  {t.export.importReplace}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportPreview(null);
                    setImportError(null);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium leading-snug text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  {t.export.cancel}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </ModalDialog>
  );
}
