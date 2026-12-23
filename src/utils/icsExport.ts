import {
  DEFAULT_SYNC_SETTINGS,
  SHIFT_DEFINITIONS,
  SHIFT_ORDER,
  type DaySchedule,
  type Language,
  type LeaveType,
  type ShiftAssignment,
  type ShiftId,
} from '../types/schedule';
import {
  Temporal,
  addDays,
  formatYearMonthKey,
  getLocalTimeZone,
  getShiftZonedRange,
  isValidDateKey,
} from './temporal';

const UTF8_ENCODER = new TextEncoder();
const MAX_ICS_LINE_OCTETS = 75;
const CONTINUATION_MAX_OCTETS = MAX_ICS_LINE_OCTETS - 1; // Leading SPACE occupies 1 octet
const CRLF = '\r\n';

export type IcsExportScope =
  | { type: 'month'; year: number; month: number }
  | { type: 'all' };

export interface GenerateIcsOptions {
  days: Record<string, DaySchedule>;
  scope: IcsExportScope;
  lang: Language;
  tagPrefix?: string;
  includeLeaveEvents?: boolean;
  timeZone?: string;
  calendarName?: string;
}

const SHIFT_LABELS: Readonly<Record<Language, Record<ShiftId, string>>> = {
  en: {
    night: 'Night',
    day: 'Day',
    evening: 'Evening',
  },
  th: {
    night: 'เวรดึก',
    day: 'เวรเช้า',
    evening: 'เวรบ่าย',
  },
};

const LEAVE_LABELS: Readonly<Record<Language, Record<LeaveType, string>>> = {
  en: {
    off: 'Day Off',
    vacation: 'Vacation',
    sick: 'Sick Leave',
    personal: 'Personal Leave',
  },
  th: {
    off: 'วันหยุด',
    vacation: 'ลาพักร้อน',
    sick: 'ลาป่วย',
    personal: 'ลากิจ',
  },
};

/**
 * Folds a single RFC 5545 content line so that neither the initial line nor any
 * folded continuation line (including its leading SPACE) exceeds 75 UTF-8 octets.
 * Splits strictly on Unicode codepoint boundaries to never corrupt multi-byte Thai
 * or emoji sequences.
 */
export function foldIcsLine(line: string): string {
  if (UTF8_ENCODER.encode(line).byteLength <= MAX_ICS_LINE_OCTETS) {
    return line;
  }

  const segments: string[] = [];
  let current = '';
  let currentBytes = 0;
  let maxBytes = MAX_ICS_LINE_OCTETS;

  for (const char of line) {
    const charBytes = UTF8_ENCODER.encode(char).byteLength;
    if (currentBytes + charBytes > maxBytes && current.length > 0) {
      segments.push(current);
      current = char;
      currentBytes = charBytes;
      maxBytes = CONTINUATION_MAX_OCTETS;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }

  if (current.length > 0) {
    segments.push(current);
  }

  return segments.join(`${CRLF} `);
}

/**
 * Escapes RFC 5545 TEXT property values:
 * backslash first, then semicolons, commas, and CR/LF newlines.
 */
export function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function pad4(n: number): string {
  return String(n).padStart(4, '0');
}

function formatUtcInstant(instant: ReturnType<typeof Temporal.Now.instant>): string {
  const utc = instant.toZonedDateTimeISO('UTC');
  return (
    `${pad4(utc.year)}${pad2(utc.month)}${pad2(utc.day)}T` +
    `${pad2(utc.hour)}${pad2(utc.minute)}${pad2(utc.second)}Z`
  );
}

function formatCompactDateKey(dateKey: string): string {
  return dateKey.replace(/-/g, '');
}

function parseUpdatedAtInstant(
  updatedAt: string | undefined,
): ReturnType<typeof Temporal.Now.instant> | null {
  if (!updatedAt) return null;
  try {
    return Temporal.Instant.from(updatedAt);
  } catch {
    const ms = Date.parse(updatedAt);
    if (!Number.isFinite(ms)) return null;
    try {
      return Temporal.Instant.fromEpochMilliseconds(ms);
    } catch {
      return null;
    }
  }
}

function deriveSequence(updatedAt: string | undefined): number {
  const instant = parseUpdatedAtInstant(updatedAt);
  if (!instant) return 0;
  const epochSeconds = Math.floor(instant.epochMilliseconds / 1000);
  return epochSeconds > 0 ? epochSeconds : 0;
}

function canonicalizeShifts(shifts: readonly ShiftAssignment[]): ShiftAssignment[] {
  const byId = new Map<ShiftId, ShiftAssignment>();
  for (const shift of shifts) {
    if (!SHIFT_ORDER.includes(shift.id)) continue;
    const prev = byId.get(shift.id);
    byId.set(shift.id, {
      id: shift.id,
      isOT: prev ? prev.isOT || Boolean(shift.isOT) : Boolean(shift.isOT),
    });
  }
  const ordered: ShiftAssignment[] = [];
  for (const id of SHIFT_ORDER) {
    const item = byId.get(id);
    if (item) ordered.push(item);
  }
  return ordered;
}

const NOTE_SUMMARY_MAX_CHARS = 60;

function applyPrefix(prefix: string, title: string): string {
  const trimmed = prefix.trim();
  return trimmed ? `${trimmed} ${title}` : title;
}

function formatNoteFirstLinePreview(trimmedNote: string): string {
  const firstLine = (trimmedNote.split(/\r\n|\r|\n/)[0] ?? '').trim();
  const chars = Array.from(firstLine);
  if (chars.length <= NOTE_SUMMARY_MAX_CHARS) {
    return firstLine;
  }
  return `${chars.slice(0, NOTE_SUMMARY_MAX_CHARS - 1).join('').trimEnd()}…`;
}

/**
 * Generates an RFC 5545 compliant iCalendar (.ics) string for the requested scope.
 * - Timed shifts are emitted in UTC (`YYYYMMDDTHHMMSSZ`) to avoid dangling `TZID`s.
 * - All-day leave and note-only events use `VALUE=DATE` with exclusive `DTEND` (`dateKey + 1 day`).
 * - Uses deterministic UIDs and `SEQUENCE` derived from `updatedAt` so re-imports update cleanly.
 */
export function generateIcsContent(options: GenerateIcsOptions): string {
  const {
    days,
    scope,
    lang,
    tagPrefix = DEFAULT_SYNC_SETTINGS.eventTagPrefix,
    includeLeaveEvents = true,
    timeZone = getLocalTimeZone(),
    calendarName = DEFAULT_SYNC_SETTINGS.dedicatedCalendarName,
  } = options;

  const resolvedCalName = calendarName.trim() || DEFAULT_SYNC_SETTINGS.dedicatedCalendarName;
  const monthPrefix =
    scope.type === 'month' ? `${formatYearMonthKey(scope.year, scope.month)}-` : null;

  const fallbackStampInstant = Temporal.Now.instant();

  const matchingDateKeys = Object.keys(days)
    .filter((key) => {
      if (!isValidDateKey(key)) return false;
      if (monthPrefix && !key.startsWith(monthPrefix)) return false;
      return true;
    })
    .sort((a, b) => a.localeCompare(b));

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nurse Schedule Planner//nurse-schule-web//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(resolvedCalName)}`,
  ];

  for (const dateKey of matchingDateKeys) {
    const day = days[dateKey];
    if (!day) continue;

    const updatedInstant = parseUpdatedAtInstant(day.updatedAt);
    const dtStamp = formatUtcInstant(updatedInstant ?? fallbackStampInstant);
    const sequence = deriveSequence(day.updatedAt);
    const trimmedNote = day.note?.trim() ?? '';

    const shifts = canonicalizeShifts(Array.isArray(day.shifts) ? day.shifts : []);
    for (const shift of shifts) {
      const def = SHIFT_DEFINITIONS[shift.id];
      const range = getShiftZonedRange(dateKey, shift.id, timeZone);
      const dtStart = formatUtcInstant(range.start.toInstant());
      const dtEnd = formatUtcInstant(range.end.toInstant());

      const shiftLabel = SHIFT_LABELS[lang][shift.id];
      const otSuffix = shift.isOT ? ' (OT)' : '';
      const summary = applyPrefix(tagPrefix, `${shiftLabel} ${def.timeRangeLabel}${otSuffix}`);

      const descParts: string[] = [`${shiftLabel} (${def.timeRangeLabel})${otSuffix}`];
      if (trimmedNote) {
        descParts.push(trimmedNote);
      }

      const categories = shift.isOT
        ? `${escapeIcsText('Nurse Schedule')},${escapeIcsText('OT')}`
        : escapeIcsText('Nurse Schedule');

      lines.push(
        'BEGIN:VEVENT',
        `UID:nurse-${dateKey}-${shift.id}@nurse-schule-web`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
        `CATEGORIES:${categories}`,
        `SEQUENCE:${sequence}`,
        'TRANSP:OPAQUE',
        'END:VEVENT',
      );
    }

    const hasLeaveEvent = Boolean(includeLeaveEvents && day.leave && LEAVE_LABELS[lang][day.leave]);
    if (hasLeaveEvent && day.leave) {
      const leaveLabel = LEAVE_LABELS[lang][day.leave];
      const summary = applyPrefix(tagPrefix, leaveLabel);
      const nextDateKey = addDays(dateKey, 1);

      lines.push(
        'BEGIN:VEVENT',
        `UID:nurse-${dateKey}-leave@nurse-schule-web`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${formatCompactDateKey(dateKey)}`,
        `DTEND;VALUE=DATE:${formatCompactDateKey(nextDateKey)}`,
        `SUMMARY:${escapeIcsText(summary)}`,
      );

      if (trimmedNote) {
        lines.push(`DESCRIPTION:${escapeIcsText(trimmedNote)}`);
      }

      lines.push(
        `CATEGORIES:${escapeIcsText('Nurse Schedule')}`,
        `SEQUENCE:${sequence}`,
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      );
    }

    if (shifts.length === 0 && !hasLeaveEvent && trimmedNote) {
      const notePrefix = lang === 'th' ? 'บันทึก' : 'Note';
      const firstLinePreview = formatNoteFirstLinePreview(trimmedNote);
      const summary = applyPrefix(tagPrefix, `${notePrefix}: ${firstLinePreview}`);
      const nextDateKey = addDays(dateKey, 1);

      lines.push(
        'BEGIN:VEVENT',
        `UID:nurse-${dateKey}-note@nurse-schule-web`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${formatCompactDateKey(dateKey)}`,
        `DTEND;VALUE=DATE:${formatCompactDateKey(nextDateKey)}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        `DESCRIPTION:${escapeIcsText(trimmedNote)}`,
        `CATEGORIES:${escapeIcsText('Nurse Schedule')},${escapeIcsText('Note')}`,
        `SEQUENCE:${sequence}`,
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      );
    }
  }

  lines.push('END:VCALENDAR');

  return `${lines.map(foldIcsLine).join(CRLF)}${CRLF}`;
}

/**
 * Triggers a browser file download for an `.ics` calendar string.
 */
export function downloadIcsFile(content: string, filename: string): void {
  const safeName = filename.trim() || 'nurse-schedule.ics';
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
