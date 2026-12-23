import { describe, expect, it, vi } from 'vitest';
import type { DaySchedule } from '../../types/schedule';
import {
  downloadIcsFile,
  escapeIcsText,
  foldIcsLine,
  generateIcsContent,
} from '../icsExport';

const encoder = new TextEncoder();

function unfoldIcs(ics: string): string {
  return ics.replace(/\r\n[ \t]/g, '');
}

describe('icsExport', () => {
  describe('escapeIcsText', () => {
    it('escapes backslashes first, then semicolons, commas, and CRLF/LF newlines', () => {
      const input = 'Ward A\\B; Floor 2, Bed 3\r\nLine 2\nLine 3\rLine 4';
      expect(escapeIcsText(input)).toBe(
        'Ward A\\\\B\\; Floor 2\\, Bed 3\\nLine 2\\nLine 3\\nLine 4',
      );
    });

    it('does not double-escape literal backslash-n vs actual newline', () => {
      expect(escapeIcsText('a\\nb\nc')).toBe('a\\\\nb\\nc');
    });
  });

  describe('foldIcsLine', () => {
    it('leaves ASCII lines of 75 octets or fewer untouched', () => {
      const exact75 = 'A'.repeat(75);
      expect(foldIcsLine(exact75)).toBe(exact75);
      expect(foldIcsLine('')).toBe('');
    });

    it('folds long ASCII lines so every physical line including continuation space is <= 75 octets', () => {
      const line = 'DESCRIPTION:' + 'X'.repeat(200);
      const folded = foldIcsLine(line);
      const physicalLines = folded.split('\r\n');

      expect(physicalLines.length).toBeGreaterThan(2);
      for (const part of physicalLines) {
        expect(encoder.encode(part).byteLength).toBeLessThanOrEqual(75);
      }
      expect(physicalLines[1].startsWith(' ')).toBe(true);
      expect(unfoldIcs(folded)).toBe(line);
    });

    it('folds multi-byte Thai text by 75 UTF-8 octets (not UTF-16 length) without corrupting codepoints', () => {
      // 30 Thai chars = 30 UTF-16 code units, but 90 UTF-8 bytes (> 75)
      const thaiText = 'DESCRIPTION:' + 'เวรเช้าหอผู้ป่วยอายุรกรรมหญิงชั้นสี่เตียงสิบสอง'.repeat(2);
      expect(thaiText.length).toBeGreaterThan(75);

      const shortUtf16LongUtf8 = 'SUMMARY:' + 'ก'.repeat(30); // length 38, UTF-8 bytes = 8 + 90 = 98
      expect(shortUtf16LongUtf8.length).toBeLessThan(75);
      expect(encoder.encode(shortUtf16LongUtf8).byteLength).toBe(98);

      const foldedShort = foldIcsLine(shortUtf16LongUtf8);
      const shortParts = foldedShort.split('\r\n');
      expect(shortParts.length).toBe(2);
      for (const part of shortParts) {
        expect(encoder.encode(part).byteLength).toBeLessThanOrEqual(75);
        expect(part).not.toContain('\uFFFD');
      }
      expect(unfoldIcs(foldedShort)).toBe(shortUtf16LongUtf8);

      const foldedLong = foldIcsLine(thaiText);
      const longParts = foldedLong.split('\r\n');
      expect(longParts.length).toBeGreaterThan(3);
      for (const part of longParts) {
        expect(encoder.encode(part).byteLength).toBeLessThanOrEqual(75);
        expect(part).not.toContain('\uFFFD');
      }
      expect(unfoldIcs(foldedLong)).toBe(thaiText);
    });

    it('never splits 4-byte emoji surrogate pairs on the 75-octet boundary', () => {
      // 73 ASCII bytes + 4-byte emoji = 77 bytes -> emoji must move cleanly to next line
      const line = 'A'.repeat(73) + '🏥' + 'B'.repeat(10);
      const folded = foldIcsLine(line);
      const parts = folded.split('\r\n');

      expect(parts).toHaveLength(2);
      expect(parts[0]).toBe('A'.repeat(73));
      expect(parts[1]).toBe(' 🏥' + 'B'.repeat(10));
      for (const part of parts) {
        expect(encoder.encode(part).byteLength).toBeLessThanOrEqual(75);
      }
      expect(unfoldIcs(folded)).toBe(line);
    });
  });

  describe('generateIcsContent', () => {
    it('emits valid RFC 5545 VCALENDAR with CRLF endings, UTC timed shifts, and no dangling TZID', () => {
      const days: Record<string, DaySchedule> = {
        '2026-12-15': {
          dateKey: '2026-12-15',
          shifts: [
            { id: 'evening', isOT: true },
            { id: 'night', isOT: false },
          ],
          note: 'Ward 4B; swap with Ploy, bring badge\nCheck vitals',
          updatedAt: '2026-12-10T05:30:00.000Z',
        },
      };

      const ics = generateIcsContent({
        days,
        scope: { type: 'month', year: 2026, month: 12 },
        lang: 'en',
        timeZone: 'Asia/Bangkok',
        calendarName: 'Nurse Schedule',
        tagPrefix: '[Nurse]',
      });

      // Strict CRLF endings everywhere, no bare LF
      expect(ics.endsWith('\r\n')).toBe(true);
      expect(ics.replace(/\r\n/g, '')).not.toContain('\n');

      // Every physical line <= 75 UTF-8 octets
      for (const line of ics.slice(0, -2).split('\r\n')) {
        expect(encoder.encode(line).byteLength).toBeLessThanOrEqual(75);
      }

      // No dangling TZID
      expect(ics).not.toContain('TZID=');

      const unfolded = unfoldIcs(ics);
      expect(unfolded).toContain('BEGIN:VCALENDAR\r\n');
      expect(unfolded).toContain('VERSION:2.0\r\n');
      expect(unfolded).toContain('PRODID:-//Nurse Schedule Planner//nurse-schule-web//EN\r\n');
      expect(unfolded).toContain('CALSCALE:GREGORIAN\r\n');
      expect(unfolded).toContain('X-WR-CALNAME:Nurse Schedule\r\n');
      expect(unfolded).toContain('END:VCALENDAR\r\n');

      // Canonical order: night before evening
      const nightUidIdx = unfolded.indexOf('UID:nurse-2026-12-15-night@nurse-schule-web');
      const eveningUidIdx = unfolded.indexOf('UID:nurse-2026-12-15-evening@nurse-schule-web');
      expect(nightUidIdx).toBeGreaterThan(-1);
      expect(eveningUidIdx).toBeGreaterThan(nightUidIdx);

      // Asia/Bangkok (+07:00):
      // Night 00:00-08:00 local -> 2026-12-14T17:00:00Z to 2026-12-15T01:00:00Z
      expect(unfolded).toContain('DTSTART:20261214T170000Z\r\n');
      expect(unfolded).toContain('DTEND:20261215T010000Z\r\n');

      // Evening 16:00-00:00 local -> 2026-12-15T09:00:00Z to 2026-12-15T17:00:00Z
      expect(unfolded).toContain('DTSTART:20261215T090000Z\r\n');
      expect(unfolded).toContain('DTEND:20261215T170000Z\r\n');

      // Deterministic SEQUENCE from updatedAt epoch seconds
      const expectedSeq = Math.floor(Date.parse('2026-12-10T05:30:00.000Z') / 1000);
      expect(unfolded).toContain(`SEQUENCE:${expectedSeq}\r\n`);
      expect(unfolded).toContain('DTSTAMP:20261210T053000Z\r\n');

      // Categories & escaped description
      expect(unfolded).toContain('CATEGORIES:Nurse Schedule\r\n');
      expect(unfolded).toContain('CATEGORIES:Nurse Schedule,OT\r\n');
      expect(unfolded).toContain('Ward 4B\\; swap with Ploy\\, bring badge\\nCheck vitals');
    });

    it('handles Dec 31 evening 16:00–00:00 midnight rollover cleanly across year boundary', () => {
      const days: Record<string, DaySchedule> = {
        '2026-12-31': {
          dateKey: '2026-12-31',
          shifts: [{ id: 'evening', isOT: false }],
          updatedAt: '2026-12-31T00:00:00.000Z',
        },
      };

      const icsUtc = unfoldIcs(
        generateIcsContent({
          days,
          scope: { type: 'month', year: 2026, month: 12 },
          lang: 'en',
          timeZone: 'UTC',
        }),
      );

      expect(icsUtc).toContain('UID:nurse-2026-12-31-evening@nurse-schule-web\r\n');
      expect(icsUtc).toContain('DTSTART:20261231T160000Z\r\n');
      expect(icsUtc).toContain('DTEND:20270101T000000Z\r\n');

      const icsNewYork = unfoldIcs(
        generateIcsContent({
          days,
          scope: { type: 'month', year: 2026, month: 12 },
          lang: 'en',
          timeZone: 'America/New_York',
        }),
      );

      // EST (-05:00): 16:00 local = 21:00Z, 00:00 Jan 1 local = 05:00Z Jan 1
      expect(icsNewYork).toContain('DTSTART:20261231T210000Z\r\n');
      expect(icsNewYork).toContain('DTEND:20270101T050000Z\r\n');
    });

    it('emits all-day VALUE=DATE leave events with exclusive DTEND (+1 day) and respects includeLeaveEvents', () => {
      const days: Record<string, DaySchedule> = {
        '2026-12-30': {
          dateKey: '2026-12-30',
          shifts: [],
          leave: 'off',
          updatedAt: '',
        },
        '2026-12-31': {
          dateKey: '2026-12-31',
          shifts: [],
          leave: 'vacation',
          note: 'New Year trip',
          updatedAt: '',
        },
      };

      const withLeave = unfoldIcs(
        generateIcsContent({
          days,
          scope: { type: 'month', year: 2026, month: 12 },
          lang: 'th',
          timeZone: 'Asia/Bangkok',
          includeLeaveEvents: true,
        }),
      );

      expect(withLeave).toContain('UID:nurse-2026-12-30-leave@nurse-schule-web\r\n');
      expect(withLeave).toContain('UID:nurse-2026-12-31-leave@nurse-schule-web\r\n');
      expect(withLeave).not.toContain('UID:nurse-2026-12-31-note@nurse-schule-web\r\n');
      expect(withLeave).toContain('DTSTART;VALUE=DATE:20261231\r\n');
      expect(withLeave).toContain('DTEND;VALUE=DATE:20270101\r\n');
      expect(withLeave).toContain('SUMMARY:[Nurse] ลาพักร้อน\r\n');
      expect(withLeave).toContain('SEQUENCE:0\r\n');

      const withoutLeave = unfoldIcs(
        generateIcsContent({
          days,
          scope: { type: 'month', year: 2026, month: 12 },
          lang: 'th',
          timeZone: 'Asia/Bangkok',
          includeLeaveEvents: false,
        }),
      );

      // Leave events are omitted, leave-without-note emits nothing, and noted day falls back to note VEVENT
      expect(withoutLeave).not.toContain('UID:nurse-2026-12-30-leave@nurse-schule-web');
      expect(withoutLeave).not.toContain('UID:nurse-2026-12-31-leave@nurse-schule-web');
      expect(withoutLeave).toContain('UID:nurse-2026-12-31-note@nurse-schule-web\r\n');
    });

    it('emits an all-day VEVENT for note-only days with EN/TH summary prefixes, exclusive +1d DTEND, and Note category', () => {
      const days: Record<string, DaySchedule> = {
        '2026-12-10': {
          dateKey: '2026-12-10',
          shifts: [],
          note: 'Submit ward CME certificate before 16:00\nBring signed form to nursing office',
          updatedAt: '2026-12-09T12:00:00.000Z',
        },
        '2026-12-31': {
          dateKey: '2026-12-31',
          shifts: [],
          note: 'This is a very long first line note that exceeds sixty characters to verify clean ellipsis truncation',
          updatedAt: '2026-12-09T12:00:00.000Z',
        },
      };

      const enIcs = generateIcsContent({
        days,
        scope: { type: 'month', year: 2026, month: 12 },
        lang: 'en',
        timeZone: 'Asia/Bangkok',
        tagPrefix: '[Nurse]',
      });
      const enUnfolded = unfoldIcs(enIcs);

      expect(enUnfolded).toContain('UID:nurse-2026-12-10-note@nurse-schule-web\r\n');
      expect(enUnfolded).toContain('DTSTART;VALUE=DATE:20261210\r\n');
      expect(enUnfolded).toContain('DTEND;VALUE=DATE:20261211\r\n');
      expect(enUnfolded).toContain(
        'SUMMARY:[Nurse] Note: Submit ward CME certificate before 16:00\r\n',
      );
      expect(enUnfolded).toContain(
        'DESCRIPTION:Submit ward CME certificate before 16:00\\nBring signed form to nursing office\r\n',
      );
      expect(enUnfolded).toContain('CATEGORIES:Nurse Schedule,Note\r\n');
      expect(enUnfolded).toContain('TRANSP:TRANSPARENT\r\n');

      // Year-boundary exclusive +1d DTEND and ~60-char ellipsis truncation on first line
      expect(enUnfolded).toContain('UID:nurse-2026-12-31-note@nurse-schule-web\r\n');
      expect(enUnfolded).toContain('DTSTART;VALUE=DATE:20261231\r\n');
      expect(enUnfolded).toContain('DTEND;VALUE=DATE:20270101\r\n');
      expect(enUnfolded).toContain(
        'SUMMARY:[Nurse] Note: This is a very long first line note that exceeds sixty char…\r\n',
      );

      // Thai locale prefix
      const thUnfolded = unfoldIcs(
        generateIcsContent({
          days,
          scope: { type: 'month', year: 2026, month: 12 },
          lang: 'th',
          timeZone: 'Asia/Bangkok',
          tagPrefix: '[Nurse]',
        }),
      );
      expect(thUnfolded).toContain(
        'SUMMARY:[Nurse] บันทึก: Submit ward CME certificate before 16:00\r\n',
      );
    });

    it('folds long Thai multi-line notes on note-only days strictly to <= 75 UTF-8 octets per line', () => {
      const longThaiMultilineNote =
        'ประชุมทีมพยาบาลหอผู้ป่วยวิกฤตอายุรกรรมชั้นสี่เพื่อทบทวนแนวทางการดูแลผู้ป่วยใช้เครื่องช่วยหายใจ\n' +
        'เตรียมเอกสารประเมินสมรรถนะประจำปี; ส่งหัวหน้าตึกก่อนเที่ยง, ตรวจสอบตารางแลกเวรเดือนมกราคม';

      const days: Record<string, DaySchedule> = {
        '2026-12-18': {
          dateKey: '2026-12-18',
          shifts: [],
          note: longThaiMultilineNote,
          updatedAt: '2026-12-10T08:00:00.000Z',
        },
      };

      const ics = generateIcsContent({
        days,
        scope: { type: 'month', year: 2026, month: 12 },
        lang: 'th',
        timeZone: 'Asia/Bangkok',
        tagPrefix: '[Nurse]',
      });

      const physicalLines = ics.slice(0, -2).split('\r\n');
      expect(physicalLines.length).toBeGreaterThan(10);
      for (const line of physicalLines) {
        expect(encoder.encode(line).byteLength).toBeLessThanOrEqual(75);
        expect(line).not.toContain('\uFFFD');
      }

      const unfolded = unfoldIcs(ics);
      expect(unfolded).toContain('UID:nurse-2026-12-18-note@nurse-schule-web\r\n');
      expect(unfolded).toContain('SUMMARY:[Nurse] บันทึก: ประชุมทีมพยาบาลหอผู้ป่วยวิกฤตอายุรกรรมชั้นสี่เพื่อทบทวนแนวท…\r\n');
      expect(unfolded).toContain(
        'DESCRIPTION:ประชุมทีมพยาบาลหอผู้ป่วยวิกฤตอายุรกรรมชั้นสี่เพื่อทบทวนแนวทางการดูแลผู้ป่วยใช้เครื่องช่วยหายใจ\\n' +
          'เตรียมเอกสารประเมินสมรรถนะประจำปี\\; ส่งหัวหน้าตึกก่อนเที่ยง\\, ตรวจสอบตารางแลกเวรเดือนมกราคม\r\n',
      );
      expect(unfolded).toContain('CATEGORIES:Nurse Schedule,Note\r\n');
    });

    it('attaches notes to shift VEVENTs without emitting a duplicate note-only event', () => {
      const days: Record<string, DaySchedule> = {
        '2026-12-12': {
          dateKey: '2026-12-12',
          shifts: [{ id: 'day', isOT: false }],
          note: 'Bring stethoscope and ward keycard',
          updatedAt: '2026-12-11T09:00:00.000Z',
        },
      };

      const unfolded = unfoldIcs(
        generateIcsContent({
          days,
          scope: { type: 'month', year: 2026, month: 12 },
          lang: 'en',
          timeZone: 'Asia/Bangkok',
        }),
      );

      expect(unfolded).toContain('UID:nurse-2026-12-12-day@nurse-schule-web\r\n');
      expect(unfolded).toContain('Bring stethoscope and ward keycard');
      expect(unfolded).not.toContain('UID:nurse-2026-12-12-note@nurse-schule-web');
      expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    });

    it('filters by month scope vs all scope and folds long Thai descriptions strictly at 75 octets', () => {
      const longThaiNote =
        'รับเวรต่อจากพี่แนน หอผู้ป่วยวิกฤตศัลยกรรมหัวใจ เตียง 1-4; ตรวจเอกสารส่งเวร, เซ็นรับอุปกรณ์ครบถ้วน';
      const days: Record<string, DaySchedule> = {
        '2026-11-30': {
          dateKey: '2026-11-30',
          shifts: [{ id: 'day', isOT: false }],
          updatedAt: '2026-11-01T00:00:00Z',
        },
        '2026-12-01': {
          dateKey: '2026-12-01',
          shifts: [{ id: 'day', isOT: true }],
          note: longThaiNote,
          updatedAt: '2026-12-01T00:00:00Z',
        },
      };

      const decOnly = generateIcsContent({
        days,
        scope: { type: 'month', year: 2026, month: 12 },
        lang: 'th',
        timeZone: 'Asia/Bangkok',
      });

      for (const line of decOnly.slice(0, -2).split('\r\n')) {
        expect(encoder.encode(line).byteLength).toBeLessThanOrEqual(75);
      }

      const decUnfolded = unfoldIcs(decOnly);
      expect(decUnfolded).toContain('UID:nurse-2026-12-01-day@nurse-schule-web');
      expect(decUnfolded).not.toContain('UID:nurse-2026-11-30-day@nurse-schule-web');
      expect(decUnfolded).toContain('เวรเช้า 08:00–16:00 (OT)');

      const allMonths = unfoldIcs(
        generateIcsContent({
          days,
          scope: { type: 'all' },
          lang: 'th',
          timeZone: 'Asia/Bangkok',
        }),
      );

      const novIdx = allMonths.indexOf('UID:nurse-2026-11-30-day@nurse-schule-web');
      const decIdx = allMonths.indexOf('UID:nurse-2026-12-01-day@nurse-schule-web');
      expect(novIdx).toBeGreaterThan(-1);
      expect(decIdx).toBeGreaterThan(novIdx);
    });
  });

  describe('downloadIcsFile', () => {
    it('triggers a Blob anchor download with text/calendar MIME type', () => {
      const createObjectURL = vi.fn(() => 'blob:mock-ics-url');
      const revokeObjectURL = vi.fn();
      vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });

      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      downloadIcsFile('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', 'dec-2026.ics');

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blobArg = (createObjectURL.mock.calls as unknown[][])[0][0];
      expect(blobArg).toBeInstanceOf(Blob);
      expect((blobArg as Blob).type).toContain('text/calendar');
      expect(clickSpy).toHaveBeenCalledTimes(1);

      clickSpy.mockRestore();
      vi.unstubAllGlobals();
    });
  });
});
