import {
  SHIFT_DEFINITIONS,
  SHIFT_ORDER,
  type DaySchedule,
  type Language,
  type LeaveType,
  type ShiftAssignment,
  type ShiftId,
  type WeekStartsOn,
} from '../types/schedule';
import { getMonthGridDays } from './temporal';

export interface ScheduleImageSummary {
  nightCount: number;
  dayCount: number;
  eveningCount: number;
  otCount: number;
  offLeaveCount: number;
  totalHours: number;
}

export interface ScheduleImageLabels {
  night: string;
  day: string;
  evening: string;
  nightShort: string;
  dayShort: string;
  eveningShort: string;
  ot: string;
  off: string;
  hours: string;
  leaveLabels: Record<LeaveType, string>;
  footer: string;
}

export interface RenderScheduleCanvasOptions {
  year: number;
  month: number;
  days: Record<string, DaySchedule>;
  lang: Language;
  weekStartsOn: WeekStartsOn;
  monthTitle: string;
  weekdayLabels: string[];
  summary: ScheduleImageSummary;
  labels: ScheduleImageLabels;
}

const FONT_STACK = '"Plus Jakarta Sans", "Noto Sans Thai", system-ui, -apple-system, sans-serif';
const FONT_LOAD_TIMEOUT_MS = 1500;
const CANVAS_SCALE = 2;
const LOGICAL_WIDTH = 1200;

interface ShiftPalette {
  bg: string;
  text: string;
  border: string;
  accent: string;
}

const LIGHT_PALETTE = {
  pageBg: '#F8FAFC',
  cardBg: '#FFFFFF',
  cardBorder: '#E2E8F0',
  headerAccent: '#0F766E',
  textPrimary: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  outOfMonthBg: '#F8FAFC',
  outOfMonthText: '#94A3B8',
  weekendHeaderBg: '#F1F5F9',
  weekdayHeaderBg: '#F8FAFC',
  gridBorder: '#E2E8F0',
  leaveBg: '#F1F5F9',
  leaveText: '#334155',
  leaveBorder: '#CBD5E1',
  otBg: '#FFE4E6',
  otText: '#9F1239',
  otBorder: '#E11D48',
  noteText: '#475569',
} as const;

const SHIFT_PALETTES: Readonly<Record<ShiftId, ShiftPalette>> = {
  night: {
    bg: '#DBEAFE',
    text: '#1E40AF',
    border: '#93C5FD',
    accent: '#2563EB',
  },
  day: {
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FCD34D',
    accent: '#D97706',
  },
  evening: {
    bg: '#CCFBF1',
    text: '#115E59',
    border: '#5EEAD4',
    accent: '#0D9488',
  },
};

async function waitForFonts(timeoutMs: number = FONT_LOAD_TIMEOUT_MS): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts) {
    return;
  }

  const tasks: Promise<unknown>[] = [document.fonts.ready];
  if (typeof document.fonts.load === 'function') {
    tasks.push(
      document.fonts.load('600 16px "Plus Jakarta Sans"').catch(() => []),
      document.fonts.load('700 26px "Plus Jakarta Sans"').catch(() => []),
      document.fonts.load('600 16px "Noto Sans Thai"').catch(() => []),
      document.fonts.load('700 26px "Noto Sans Thai"').catch(() => []),
    );
  }

  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timerId = setTimeout(resolve, timeoutMs);
  });

  try {
    await Promise.race([Promise.allSettled(tasks), timeout]);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fillAndStrokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fill: string,
  stroke?: string,
  lineWidth = 1,
): void {
  drawRoundedRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  const ellipsisWidth = ctx.measureText(ellipsis).width;
  if (ellipsisWidth >= maxWidth) return '';

  let result = '';
  for (const char of text) {
    const candidate = result + char;
    if (ctx.measureText(candidate).width + ellipsisWidth > maxWidth) {
      break;
    }
    result = candidate;
  }
  return result + ellipsis;
}

function getOrderedShifts(day: DaySchedule | undefined): ShiftAssignment[] {
  if (!day || !Array.isArray(day.shifts)) return [];
  const map = new Map<ShiftId, ShiftAssignment>();
  for (const shift of day.shifts) {
    if (!SHIFT_ORDER.includes(shift.id)) continue;
    const prev = map.get(shift.id);
    map.set(shift.id, {
      id: shift.id,
      isOT: prev ? prev.isOT || Boolean(shift.isOT) : Boolean(shift.isOT),
    });
  }
  const ordered: ShiftAssignment[] = [];
  for (const id of SHIFT_ORDER) {
    const entry = map.get(id);
    if (entry) ordered.push(entry);
  }
  return ordered;
}

function getShiftLabel(id: ShiftId, labels: ScheduleImageLabels): string {
  if (id === 'night') return labels.night;
  if (id === 'day') return labels.day;
  return labels.evening;
}

function getShiftShortLabel(id: ShiftId, labels: ScheduleImageLabels): string {
  if (id === 'night') return labels.nightShort;
  if (id === 'day') return labels.dayShort;
  return labels.eveningShort;
}

/**
 * Renders a crisp 2x HiDPI light-theme calendar schedule card onto an HTMLCanvasElement.
 * Awaits `document.fonts` with a 1500ms timeout so offline exports never hang.
 */
export async function renderScheduleCanvas(
  options: RenderScheduleCanvasOptions,
): Promise<HTMLCanvasElement> {
  const {
    year,
    month,
    days,
    lang,
    weekStartsOn,
    monthTitle,
    weekdayLabels,
    summary,
    labels,
  } = options;

  await waitForFonts(FONT_LOAD_TIMEOUT_MS);

  const gridDays = getMonthGridDays(year, month, weekStartsOn);
  const weekRows = Math.max(1, Math.ceil(gridDays.length / 7));

  const outerMargin = 28;
  const cardPadding = 28;
  const headerHeight = 62;
  const summaryHeight = 52;
  const weekdayHeaderHeight = 36;
  const cellHeight = 122;
  const footerHeight = 48;
  const sectionGap = 16;

  const gridHeight = weekdayHeaderHeight + weekRows * cellHeight;
  const cardHeight =
    cardPadding * 2 +
    headerHeight +
    sectionGap +
    summaryHeight +
    sectionGap +
    gridHeight +
    sectionGap +
    footerHeight;

  const logicalHeight = outerMargin * 2 + cardHeight;

  const canvas = document.createElement('canvas');
  canvas.width = LOGICAL_WIDTH * CANVAS_SCALE;
  canvas.height = logicalHeight * CANVAS_SCALE;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context');
  }

  ctx.scale(CANVAS_SCALE, CANVAS_SCALE);
  ctx.textBaseline = 'middle';

  // Page alabaster background
  ctx.fillStyle = LIGHT_PALETTE.pageBg;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, logicalHeight);

  // Main white card
  const cardX = outerMargin;
  const cardY = outerMargin;
  const cardW = LOGICAL_WIDTH - outerMargin * 2;

  fillAndStrokeRoundedRect(
    ctx,
    cardX,
    cardY,
    cardW,
    cardHeight,
    18,
    LIGHT_PALETTE.cardBg,
    LIGHT_PALETTE.cardBorder,
    1.25,
  );

  const contentX = cardX + cardPadding;
  const contentW = cardW - cardPadding * 2;
  let cursorY = cardY + cardPadding;

  // 1. Header Band
  fillAndStrokeRoundedRect(ctx, contentX, cursorY + 8, 6, 44, 3, LIGHT_PALETTE.headerAccent);

  ctx.fillStyle = LIGHT_PALETTE.textPrimary;
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, monthTitle, contentW - 260), contentX + 18, cursorY + 22);

  ctx.fillStyle = LIGHT_PALETTE.textMuted;
  ctx.font = `500 13px ${FONT_STACK}`;
  const subtitle =
    lang === 'th'
      ? 'ตารางเวรพยาบาล • เวรละ 8 ชั่วโมง'
      : 'Nurse Schedule Planner • 8-Hour Shift Roster';
  ctx.fillText(subtitle, contentX + 18, cursorY + 46);

  // Top-right hours highlight pill
  const totalBadgeText = `${summary.totalHours} ${labels.hours}`;
  ctx.font = `700 15px ${FONT_STACK}`;
  const badgeTextW = ctx.measureText(totalBadgeText).width;
  const badgeW = Math.max(120, badgeTextW + 32);
  const badgeH = 38;
  const badgeX = contentX + contentW - badgeW;
  const badgeY = cursorY + 11;

  fillAndStrokeRoundedRect(
    ctx,
    badgeX,
    badgeY,
    badgeW,
    badgeH,
    10,
    '#F0FDFA',
    '#99F6E4',
    1.25,
  );
  ctx.fillStyle = LIGHT_PALETTE.headerAccent;
  ctx.textAlign = 'center';
  ctx.fillText(totalBadgeText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

  cursorY += headerHeight + sectionGap;

  // 2. Monthly Summary Strip
  const summaryItems: Array<{
    label: string;
    value: string;
    bg: string;
    text: string;
    border: string;
    dot?: string;
  }> = [
    {
      label: labels.night,
      value: String(summary.nightCount),
      bg: SHIFT_PALETTES.night.bg,
      text: SHIFT_PALETTES.night.text,
      border: SHIFT_PALETTES.night.border,
      dot: SHIFT_PALETTES.night.accent,
    },
    {
      label: labels.day,
      value: String(summary.dayCount),
      bg: SHIFT_PALETTES.day.bg,
      text: SHIFT_PALETTES.day.text,
      border: SHIFT_PALETTES.day.border,
      dot: SHIFT_PALETTES.day.accent,
    },
    {
      label: labels.evening,
      value: String(summary.eveningCount),
      bg: SHIFT_PALETTES.evening.bg,
      text: SHIFT_PALETTES.evening.text,
      border: SHIFT_PALETTES.evening.border,
      dot: SHIFT_PALETTES.evening.accent,
    },
    {
      label: labels.ot,
      value: String(summary.otCount),
      bg: LIGHT_PALETTE.otBg,
      text: LIGHT_PALETTE.otText,
      border: LIGHT_PALETTE.otBorder,
    },
    {
      label: labels.off,
      value: String(summary.offLeaveCount),
      bg: LIGHT_PALETTE.leaveBg,
      text: LIGHT_PALETTE.leaveText,
      border: LIGHT_PALETTE.leaveBorder,
    },
    {
      label: labels.hours,
      value: String(summary.totalHours),
      bg: '#F8FAFC',
      text: LIGHT_PALETTE.textPrimary,
      border: '#CBD5E1',
    },
  ];

  const summaryGap = 10;
  const chipW = (contentW - summaryGap * (summaryItems.length - 1)) / summaryItems.length;

  summaryItems.forEach((item, index) => {
    const cx = contentX + index * (chipW + summaryGap);
    fillAndStrokeRoundedRect(ctx, cx, cursorY, chipW, summaryHeight, 10, item.bg, item.border, 1);

    let labelStartX = cx + 14;
    if (item.dot) {
      ctx.beginPath();
      ctx.arc(cx + 16, cursorY + summaryHeight / 2, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = item.dot;
      ctx.fill();
      labelStartX = cx + 27;
    }

    ctx.fillStyle = item.text;
    ctx.font = `600 13px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      truncateText(ctx, item.label, chipW - (labelStartX - cx) - 44),
      labelStartX,
      cursorY + summaryHeight / 2 + 0.5,
    );

    ctx.font = `700 20px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(item.value, cx + chipW - 14, cursorY + summaryHeight / 2 + 1);
  });

  cursorY += summaryHeight + sectionGap;

  // 3. 7-Column Calendar Grid
  const gridX = contentX;
  const gridY = cursorY;
  const colW = contentW / 7;

  // Clip container for crisp rounded border around the grid
  ctx.save();
  drawRoundedRectPath(ctx, gridX, gridY, contentW, gridHeight, 12);
  ctx.clip();

  // Weekday header row
  for (let col = 0; col < 7; col += 1) {
    const dow = (weekStartsOn + col) % 7;
    const isWeekend = dow === 0 || dow === 6;
    const x = gridX + col * colW;

    ctx.fillStyle = isWeekend ? LIGHT_PALETTE.weekendHeaderBg : LIGHT_PALETTE.weekdayHeaderBg;
    ctx.fillRect(x, gridY, colW, weekdayHeaderHeight);

    ctx.fillStyle = isWeekend ? LIGHT_PALETTE.textSecondary : LIGHT_PALETTE.textMuted;
    ctx.font = `700 13px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    const weekdayLabel = weekdayLabels[col] ?? '';
    ctx.fillText(weekdayLabel, x + colW / 2, gridY + weekdayHeaderHeight / 2 + 0.5);
  }

  // Day cells
  for (let i = 0; i < gridDays.length; i += 1) {
    const cell = gridDays[i];
    const row = Math.floor(i / 7);
    const col = i % 7;
    const x = gridX + col * colW;
    const y = gridY + weekdayHeaderHeight + row * cellHeight;

    ctx.fillStyle = cell.inCurrentMonth ? LIGHT_PALETTE.cardBg : LIGHT_PALETTE.outOfMonthBg;
    ctx.fillRect(x, y, colW, cellHeight);

    const schedule = days[cell.dateKey];
    const shifts = getOrderedShifts(schedule);
    const leave = schedule?.leave ?? null;
    const note = schedule?.note?.trim() ?? '';

    // Date number (top-left)
    ctx.font = cell.inCurrentMonth ? `700 14px ${FONT_STACK}` : `500 13px ${FONT_STACK}`;
    ctx.fillStyle = cell.inCurrentMonth ? LIGHT_PALETTE.textPrimary : LIGHT_PALETTE.outOfMonthText;
    ctx.textAlign = 'left';
    ctx.fillText(String(cell.day), x + 9, y + 16);

    // Subtle note indicator dot in top-right when note exists
    if (note && cell.inCurrentMonth) {
      ctx.beginPath();
      ctx.arc(x + colW - 12, y + 15, 3, 0, Math.PI * 2);
      ctx.fillStyle = LIGHT_PALETTE.headerAccent;
      ctx.fill();
    }

    if (!cell.inCurrentMonth && shifts.length === 0 && !leave) {
      continue;
    }

    ctx.save();
    if (!cell.inCurrentMonth) {
      ctx.globalAlpha = 0.45;
    }

    const innerX = x + 7;
    const innerW = colW - 14;
    let pillY = y + 29;

    // Render shift pills (up to 3)
    const isDense = shifts.length >= 3;
    const pillH = isDense ? 19 : 23;
    const pillGap = isDense ? 3 : 4;

    for (const shift of shifts) {
      const palette = SHIFT_PALETTES[shift.id];
      const def = SHIFT_DEFINITIONS[shift.id];
      const borderColor = shift.isOT ? LIGHT_PALETTE.otBorder : palette.border;
      const borderWidth = shift.isOT ? 1.75 : 1;

      fillAndStrokeRoundedRect(
        ctx,
        innerX,
        pillY,
        innerW,
        pillH,
        6,
        palette.bg,
        borderColor,
        borderWidth,
      );

      // Left accent bar
      fillAndStrokeRoundedRect(
        ctx,
        innerX + 3,
        pillY + 3,
        3.5,
        pillH - 6,
        2,
        shift.isOT ? LIGHT_PALETTE.otBorder : palette.accent,
      );

      // Right fused OT badge when shift.isOT
      let rightReserved = 6;
      if (shift.isOT) {
        const otLabel = labels.ot || 'OT';
        ctx.font = `700 10px ${FONT_STACK}`;
        const otTextW = ctx.measureText(otLabel).width;
        const otPillW = Math.min(34, otTextW + 8);
        const otPillH = pillH - 6;
        const otPillX = innerX + innerW - otPillW - 3;
        const otPillY = pillY + 3;

        fillAndStrokeRoundedRect(
          ctx,
          otPillX,
          otPillY,
          otPillW,
          otPillH,
          4,
          LIGHT_PALETTE.otBg,
          LIGHT_PALETTE.otBorder,
          0.9,
        );
        ctx.fillStyle = LIGHT_PALETTE.otText;
        ctx.textAlign = 'center';
        ctx.fillText(otLabel, otPillX + otPillW / 2, otPillY + otPillH / 2 + 0.5);
        rightReserved = otPillW + 8;
      }

      // Shift text (label + compact time)
      const shortTime =
        shift.id === 'night' ? '00–08' : shift.id === 'day' ? '08–16' : '16–00';
      const shiftName = isDense
        ? getShiftShortLabel(shift.id, labels)
        : getShiftLabel(shift.id, labels);
      const pillText = `${shiftName} ${isDense ? shortTime : def.timeRangeLabel}`;

      ctx.fillStyle = palette.text;
      ctx.font = `600 ${isDense ? 10.5 : 11.5}px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      const textMaxW = innerW - 11 - rightReserved;
      ctx.fillText(truncateText(ctx, pillText, textMaxW), innerX + 10, pillY + pillH / 2 + 0.5);

      pillY += pillH + pillGap;
    }

    // Bottom slot: Leave chip and/or note preview
    const bottomY = y + cellHeight - 24;

    if (leave) {
      const leaveText = labels.leaveLabels[leave] ?? labels.off;
      ctx.font = `600 10.5px ${FONT_STACK}`;
      const maxLeaveW = note ? innerW * 0.52 : innerW;
      const truncatedLeave = truncateText(ctx, leaveText, maxLeaveW - 12);
      const chipWidth = Math.min(maxLeaveW, ctx.measureText(truncatedLeave).width + 12);

      fillAndStrokeRoundedRect(
        ctx,
        innerX,
        bottomY,
        chipWidth,
        18,
        5,
        LIGHT_PALETTE.leaveBg,
        LIGHT_PALETTE.leaveBorder,
        1,
      );
      ctx.fillStyle = LIGHT_PALETTE.leaveText;
      ctx.textAlign = 'left';
      ctx.fillText(truncatedLeave, innerX + 6, bottomY + 9.5);

      if (note) {
        const noteX = innerX + chipWidth + 6;
        const noteMaxW = innerW - chipWidth - 6;
        if (noteMaxW > 20) {
          ctx.fillStyle = LIGHT_PALETTE.noteText;
          ctx.font = `400 10.5px ${FONT_STACK}`;
          ctx.textAlign = 'left';
          ctx.fillText(truncateText(ctx, note, noteMaxW), noteX, bottomY + 9.5);
        }
      }
    } else if (note) {
      ctx.fillStyle = LIGHT_PALETTE.noteText;
      ctx.font = `400 11px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(truncateText(ctx, note, innerW), innerX + 1, bottomY + 9.5);
    }

    ctx.restore();
  }

  // Grid inner divider lines
  ctx.strokeStyle = LIGHT_PALETTE.gridBorder;
  ctx.lineWidth = 1;

  for (let col = 1; col < 7; col += 1) {
    const x = Math.round(gridX + col * colW) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, gridY);
    ctx.lineTo(x, gridY + gridHeight);
    ctx.stroke();
  }

  // Line below weekday header
  const headerBottomY = Math.round(gridY + weekdayHeaderHeight) + 0.5;
  ctx.beginPath();
  ctx.moveTo(gridX, headerBottomY);
  ctx.lineTo(gridX + contentW, headerBottomY);
  ctx.stroke();

  for (let row = 1; row < weekRows; row += 1) {
    const y = Math.round(gridY + weekdayHeaderHeight + row * cellHeight) + 0.5;
    ctx.beginPath();
    ctx.moveTo(gridX, y);
    ctx.lineTo(gridX + contentW, y);
    ctx.stroke();
  }

  ctx.restore();

  // Outer rounded border of grid
  drawRoundedRectPath(ctx, gridX, gridY, contentW, gridHeight, 12);
  ctx.strokeStyle = LIGHT_PALETTE.gridBorder;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  cursorY += gridHeight + sectionGap;

  // 4. Footer Legend
  const legendY = cursorY + footerHeight / 2;
  const legendItems: Array<{
    text: string;
    bg: string;
    color: string;
    border: string;
    borderWidth?: number;
  }> = [
    {
      text: `${labels.night} (${SHIFT_DEFINITIONS.night.timeRangeLabel})`,
      bg: SHIFT_PALETTES.night.bg,
      color: SHIFT_PALETTES.night.text,
      border: SHIFT_PALETTES.night.border,
    },
    {
      text: `${labels.day} (${SHIFT_DEFINITIONS.day.timeRangeLabel})`,
      bg: SHIFT_PALETTES.day.bg,
      color: SHIFT_PALETTES.day.text,
      border: SHIFT_PALETTES.day.border,
    },
    {
      text: `${labels.evening} (${SHIFT_DEFINITIONS.evening.timeRangeLabel})`,
      bg: SHIFT_PALETTES.evening.bg,
      color: SHIFT_PALETTES.evening.text,
      border: SHIFT_PALETTES.evening.border,
    },
    {
      text: labels.ot,
      bg: LIGHT_PALETTE.otBg,
      color: LIGHT_PALETTE.otText,
      border: LIGHT_PALETTE.otBorder,
      borderWidth: 1.5,
    },
  ];

  let legendX = contentX;
  ctx.font = `600 12px ${FONT_STACK}`;
  for (const item of legendItems) {
    const w = ctx.measureText(item.text).width + 20;
    fillAndStrokeRoundedRect(
      ctx,
      legendX,
      legendY - 13,
      w,
      26,
      7,
      item.bg,
      item.border,
      item.borderWidth ?? 1,
    );
    ctx.fillStyle = item.color;
    ctx.textAlign = 'center';
    ctx.fillText(item.text, legendX + w / 2, legendY + 0.5);
    legendX += w + 8;
  }

  // Right-aligned footer branding/date note
  const footerMaxW = Math.max(80, contentX + contentW - legendX - 12);
  ctx.fillStyle = LIGHT_PALETTE.textMuted;
  ctx.font = `500 12px ${FONT_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText(truncateText(ctx, labels.footer, footerMaxW), contentX + contentW, legendY + 0.5);

  return canvas;
}

/**
 * Encodes an HTMLCanvasElement as a PNG Blob.
 */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to export schedule canvas to PNG blob'));
      }
    }, 'image/png');
  });
}

/**
 * Shares the rendered schedule PNG via Web Share Level 2 when supported by the browser,
 * gracefully falling back to a standard file download if unsupported or aborted.
 */
export async function exportSchedulePng(
  canvas: HTMLCanvasElement,
  filename: string,
  shareTitle?: string,
): Promise<'shared' | 'downloaded'> {
  const safeFilename = filename.trim() || 'nurse-schedule.png';
  const blob = await canvasToPngBlob(canvas);

  if (
    typeof File !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([blob], safeFilename, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: shareTitle ?? safeFilename,
        });
        return 'shared';
      }
    } catch {
      // Fall back to direct anchor download when share fails or is aborted.
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeFilename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  return 'downloaded';
}
