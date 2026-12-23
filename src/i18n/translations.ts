import type { Language, LeaveType, ShiftId, WeekStartsOn } from '../types/schedule';
import { parseDateKey } from '../utils/temporal';

export interface WeekdayLabel {
  short: string;
  long: string;
}

export interface TranslationStrings {
  appTitle: string;
  appShortTitle: string;
  appSubtitle: string;

  shiftCodes: Readonly<Record<ShiftId, string>>;
  shiftLabels: Readonly<Record<ShiftId, string>>;
  shiftFullLabels: Readonly<Record<ShiftId, string>>;
  shiftTimeRanges: Readonly<Record<ShiftId, string>>;
  otShort: string;
  otLabel: string;
  otModifier: string;
  regularLabel: string;

  leaveLabels: Readonly<Record<LeaveType, string>>;
  leaveNone: string;

  nav: {
    prevMonth: string;
    nextMonth: string;
    today: string;
    prevDay: string;
    nextDay: string;
    sync: string;
    export: string;
    settings: string;
    switchLanguage: string;
    toggleTheme: string;
    switchToLight: string;
    switchToDark: string;
  };

  summary: {
    ariaLabel: string;
    night: string;
    day: string;
    evening: string;
    ot: string;
    off: string;
    totalShifts: string;
    totalHours: string;
    regularHours: string;
    otHours: string;
    hoursUnit: string;
    shiftsUnit: string;
    daysUnit: string;
  };

  paint: {
    toolbarLabel: string;
    inspect: string;
    off: string;
    eraser: string;
    otToggle: string;
    otToggleAria: string;
    activeBannerPrefix: string;
    activeHint: string;
    eraserHint: string;
    done: string;
    undo: string;
  };

  calendar: {
    gridLabel: string;
    todayBadge: string;
    hasNote: string;
    emptyDay: string;
    keyboardHint: string;
    notesSectionTitle: string;
    notesCount: (count: number) => string;
    editNoteHint: string;
  };

  dayDetail: {
    title: string;
    shiftsHeading: string;
    otSwitchLabel: string;
    leaveHeading: string;
    leaveCoexistHint: string;
    noteHeading: string;
    notePlaceholder: string;
    clearDay: string;
    close: string;
    shiftAdded: string;
    shiftRemoved: string;
    otEnabled: string;
    otDisabled: string;
    leaveUpdated: string;
    dayCleared: string;
  };

  sync: {
    title: string;
    connectedAs: string;
    notConnected: string;
    signIn: string;
    signOut: string;
    signingIn: string;
    clientIdLabel: string;
    clientIdPlaceholder: string;
    saveClientId: string;
    clientIdSaved: string;
    clientIdMissing: string;
    setupGuideTitle: string;
    setupSteps: readonly string[];
    targetCalendarLabel: string;
    dedicatedOption: string;
    dedicatedDescription: string;
    primaryOption: string;
    primaryDescription: string;
    syncLeaveLabel: string;
    syncMonthButton: string;
    syncing: string;
    syncProgress: (done: number, total: number) => string;
    restoreButton: string;
    restoring: string;
    restorePreviewTitle: string;
    restorePreviewSummary: (days: number, shifts: number, leaves: number) => string;
    restoreEmpty: string;
    restoreMerge: string;
    restoreReplace: string;
    restoreReplaceHint: string;
    lastSynced: string;
    neverSynced: string;
    privacyNote: string;
    errors: {
      popupClosed: string;
      popupBlocked: string;
      missingScopes: string;
      scriptLoadFailed: string;
      oauthError: string;
      networkError: string;
      generic: string;
    };
  };

  export: {
    title: string;
    icsSectionTitle: string;
    icsDescription: string;
    icsMonth: string;
    icsAll: string;
    imageSectionTitle: string;
    imageDescription: string;
    downloadPng: string;
    generatingPng: string;
    printSchedule: string;
    jsonSectionTitle: string;
    jsonDescription: string;
    downloadJson: string;
    importJson: string;
    importPreviewTitle: string;
    importPreviewSummary: (days: number, shifts: number) => string;
    importMerge: string;
    importReplace: string;
    cancel: string;
    imageFooter: string;
    errors: {
      tooLarge: string;
      invalidJson: string;
      invalidSchema: string;
      pngFailed: string;
    };
  };

  settings: {
    title: string;
    languageLabel: string;
    languageEn: string;
    languageTh: string;
    themeLabel: string;
    themeSystem: string;
    themeLight: string;
    themeDark: string;
    themeCurrentlyLight: string;
    themeCurrentlyDark: string;
    weekStartLabel: string;
    weekStartSunday: string;
    weekStartMonday: string;
    syncSectionTitle: string;
    calendarNameLabel: string;
    tagPrefixLabel: string;
    clientIdLabel: string;
    dangerZoneTitle: string;
    clearMonthButton: string;
    clearMonthConfirmTitle: string;
    clearMonthConfirmDesc: string;
    resetAllButton: string;
    resetAllConfirmTitle: string;
    resetAllConfirmDesc: string;
    confirm: string;
    cancel: string;
  };

  common: {
    close: string;
    cancel: string;
    save: string;
    done: string;
    undo: string;
    loading: string;
  };

  toast: {
    undone: string;
    dayCleared: string;
    dayErased: string;
    monthCleared: (count: number) => string;
    allDataReset: string;
    importedDays: (count: number) => string;
    restoredDays: (count: number) => string;
    icsDownloaded: string;
    jsonDownloaded: string;
    pngSaved: string;
    pngShared: string;
    storageError: string;
    syncSummary: (created: number, updated: number, deleted: number, failed: number) => string;
  };
}

const EN_TRANSLATIONS: TranslationStrings = {
  appTitle: 'Nurse Schedule Planner',
  appShortTitle: 'Nurse Schedule',
  appSubtitle: 'Rotating 8-hour shift planner',

  shiftCodes: {
    night: 'N',
    day: 'D',
    evening: 'E',
  },
  shiftLabels: {
    night: 'Night',
    day: 'Day',
    evening: 'Evening',
  },
  shiftFullLabels: {
    night: 'Night Shift',
    day: 'Day Shift',
    evening: 'Evening Shift',
  },
  shiftTimeRanges: {
    night: '00:00–08:00',
    day: '08:00–16:00',
    evening: '16:00–00:00',
  },
  otShort: 'OT',
  otLabel: 'Overtime (OT)',
  otModifier: '+OT',
  regularLabel: 'Regular',

  leaveLabels: {
    off: 'Off',
    vacation: 'Vacation',
    sick: 'Sick',
    personal: 'Personal',
  },
  leaveNone: 'None',

  nav: {
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    today: 'Today',
    prevDay: 'Previous day',
    nextDay: 'Next day',
    sync: 'Sync',
    export: 'Export',
    settings: 'Settings',
    switchLanguage: 'Switch language',
    toggleTheme: 'Toggle color theme',
    switchToLight: 'Switch to light theme',
    switchToDark: 'Switch to dark theme',
  },

  summary: {
    ariaLabel: 'Monthly shift summary',
    night: 'Night',
    day: 'Day',
    evening: 'Evening',
    ot: 'OT',
    off: 'Off',
    totalShifts: 'Shifts',
    totalHours: 'Total Hours',
    regularHours: 'Regular',
    otHours: 'OT',
    hoursUnit: 'h',
    shiftsUnit: 'shifts',
    daysUnit: 'days',
  },

  paint: {
    toolbarLabel: 'Quick Paint tools',
    inspect: 'Inspect',
    off: 'Off',
    eraser: 'Eraser',
    otToggle: '+OT',
    otToggleAria: 'Toggle Overtime modifier for shift brushes',
    activeBannerPrefix: 'Paint Mode:',
    activeHint: 'Tap dates to apply',
    eraserHint: 'Tap dates to clear shifts & leave (notes kept)',
    done: 'Done',
    undo: 'Undo',
  },

  calendar: {
    gridLabel: 'Monthly shift calendar',
    todayBadge: 'Today',
    hasNote: 'Has note',
    emptyDay: 'No shifts scheduled',
    keyboardHint: 'Use arrow keys to move between dates, PageUp/PageDown for months',
    notesSectionTitle: 'Notes This Month',
    notesCount: (count) => (count === 1 ? '1 note' : `${count} notes`),
    editNoteHint: 'Tap to edit',
  },

  dayDetail: {
    title: 'Day Schedule',
    shiftsHeading: 'Shifts (8 hours each)',
    otSwitchLabel: 'Mark as OT',
    leaveHeading: 'Day Off / Leave',
    leaveCoexistHint: 'Can coexist with an OT shift if called in on a day off.',
    noteHeading: 'Note',
    notePlaceholder: 'Ward, shift swap, or reminder...',
    clearDay: 'Clear Day',
    close: 'Close',
    shiftAdded: 'Shift added',
    shiftRemoved: 'Shift removed',
    otEnabled: 'Marked as OT',
    otDisabled: 'Removed OT mark',
    leaveUpdated: 'Leave updated',
    dayCleared: 'Day cleared',
  },

  sync: {
    title: 'Google Calendar Sync',
    connectedAs: 'Connected as',
    notConnected: 'Not signed in',
    signIn: 'Sign in with Google',
    signOut: 'Sign out',
    signingIn: 'Signing in...',
    clientIdLabel: 'Google OAuth Client ID',
    clientIdPlaceholder: 'xxxx.apps.googleusercontent.com',
    saveClientId: 'Save Client ID',
    clientIdSaved: 'Client ID saved',
    clientIdMissing: 'Enter a Google OAuth Web Client ID to enable sync.',
    setupGuideTitle: 'How to set up a Google OAuth Client ID',
    setupSteps: [
      'Open Google Cloud Console, create or select a project, and enable the Google Calendar API.',
      'Go to Google Auth Platform / OAuth consent screen (External) and add your Gmail address under Test users while in Testing mode (prevents 403 access_denied).',
      'Create Credentials → OAuth client ID → Web application, and add this site origin under Authorized JavaScript origins.',
      'Copy the Client ID and paste it below (or set VITE_GOOGLE_CLIENT_ID in .env).',
    ],
    targetCalendarLabel: 'Target Calendar',
    dedicatedOption: 'Dedicated Calendar (Recommended)',
    dedicatedDescription:
      'Creates and syncs a separate calendar (e.g. "Nurse Schedule") so personal events stay untouched.',
    primaryOption: 'Primary Calendar',
    primaryDescription:
      'Syncs tagged shift events to your main calendar. Requests extra permission on sign-in.',
    syncLeaveLabel: 'Sync Day Off / Leave as all-day events',
    syncMonthButton: 'Sync Current Month',
    syncing: 'Syncing...',
    syncProgress: (done, total) => `Syncing ${done} of ${total}...`,
    restoreButton: 'Restore Current Month',
    restoring: 'Loading calendar events...',
    restorePreviewTitle: 'Restore Preview',
    restorePreviewSummary: (days, shifts, leaves) =>
      `Found ${days} day(s) with ${shifts} shift(s) and ${leaves} off/leave marker(s).`,
    restoreEmpty: 'No Nurse Schedule Planner events found for this month.',
    restoreMerge: 'Merge with Local',
    restoreReplace: 'Replace This Month',
    restoreReplaceHint: 'Only replaces dates in the selected month; other months stay intact.',
    lastSynced: 'Last synced',
    neverSynced: 'Never synced',
    privacyNote: 'OAuth tokens stay in memory only and are never saved to localStorage.',
    errors: {
      popupClosed: 'Sign-in window was closed before completing.',
      popupBlocked: 'Sign-in popup was blocked by your browser. Please allow popups and try again.',
      missingScopes: 'Google Calendar permission was not granted. Please check the calendar scope.',
      scriptLoadFailed: 'Could not load Google Sign-In script. Check your internet connection.',
      oauthError: 'Google sign-in failed. Verify your Client ID and Test Users setup.',
      networkError: 'Network error while communicating with Google Calendar.',
      generic: 'Google Calendar sync failed. Please try again.',
    },
  },

  export: {
    title: 'Export & Backup',
    icsSectionTitle: 'Calendar File (.ics)',
    icsDescription: 'Import into Apple Calendar, Google Calendar, or Outlook.',
    icsMonth: 'Download Month (.ics)',
    icsAll: 'Download All (.ics)',
    imageSectionTitle: 'Shareable Image & Print',
    imageDescription: 'Crisp light-theme schedule card ready for LINE or ward printing.',
    downloadPng: 'Save / Share PNG',
    generatingPng: 'Generating image...',
    printSchedule: 'Print / Save PDF',
    jsonSectionTitle: 'Offline Backup (JSON)',
    jsonDescription: 'Portable backup without account credentials or Google Calendar IDs.',
    downloadJson: 'Export JSON Backup',
    importJson: 'Import JSON Backup',
    importPreviewTitle: 'Backup Preview',
    importPreviewSummary: (days, shifts) =>
      `Ready to import ${days} day(s) with ${shifts} shift(s).`,
    importMerge: 'Merge',
    importReplace: 'Replace All',
    cancel: 'Cancel',
    imageFooter: 'Generated by Nurse Schedule Planner',
    errors: {
      tooLarge: 'Backup file exceeds the 1 MB size limit.',
      invalidJson: 'File is not valid JSON.',
      invalidSchema: 'Backup file format is unrecognized or contains invalid schedule data.',
      pngFailed: 'Could not generate the schedule image.',
    },
  },

  settings: {
    title: 'Settings',
    languageLabel: 'Language',
    languageEn: 'English',
    languageTh: 'ไทย',
    themeLabel: 'Appearance',
    themeSystem: 'System',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeCurrentlyLight: 'System (currently light)',
    themeCurrentlyDark: 'System (currently dark)',
    weekStartLabel: 'Week Starts On',
    weekStartSunday: 'Sunday',
    weekStartMonday: 'Monday',
    syncSectionTitle: 'Google Calendar Preferences',
    calendarNameLabel: 'Dedicated Calendar Name',
    tagPrefixLabel: 'Event Title Tag Prefix',
    clientIdLabel: 'Google OAuth Client ID (Override)',
    dangerZoneTitle: 'Danger Zone',
    clearMonthButton: 'Clear Current Month',
    clearMonthConfirmTitle: 'Clear all shifts in this month?',
    clearMonthConfirmDesc:
      'All shifts, leaves, and notes in the current month will be removed. You can undo right after.',
    resetAllButton: 'Reset All Data',
    resetAllConfirmTitle: 'Reset all schedule data?',
    resetAllConfirmDesc:
      'All saved schedules across every month will be cleared. You can undo right after.',
    confirm: 'Confirm',
    cancel: 'Cancel',
  },

  common: {
    close: 'Close',
    cancel: 'Cancel',
    save: 'Save',
    done: 'Done',
    undo: 'Undo',
    loading: 'Loading...',
  },

  toast: {
    undone: 'Action undone',
    dayCleared: 'Day cleared',
    dayErased: 'Shifts & leave erased (note kept)',
    monthCleared: (count) => `Cleared ${count} day(s) in this month`,
    allDataReset: 'All schedule data cleared',
    importedDays: (count) => `Imported ${count} day(s)`,
    restoredDays: (count) => `Restored ${count} day(s) from Google Calendar`,
    icsDownloaded: 'Calendar (.ics) file downloaded',
    jsonDownloaded: 'JSON backup downloaded',
    pngSaved: 'Schedule image saved',
    pngShared: 'Schedule image shared',
    storageError: 'Could not save to browser storage. Changes apply to this session only.',
    syncSummary: (created, updated, deleted, failed) => {
      const base = `Synced: +${created} created, ${updated} updated, -${deleted} deleted`;
      return failed > 0 ? `${base} (${failed} failed)` : base;
    },
  },
};

const TH_TRANSLATIONS: TranslationStrings = {
  appTitle: 'วางแผนตารางเวรพยาบาล',
  appShortTitle: 'ตารางเวรพยาบาล',
  appSubtitle: 'วางแผนตารางเวร 8 ชั่วโมง',

  shiftCodes: {
    night: 'ด',
    day: 'ช',
    evening: 'บ',
  },
  shiftLabels: {
    night: 'ดึก',
    day: 'เช้า',
    evening: 'บ่าย',
  },
  shiftFullLabels: {
    night: 'เวรดึก',
    day: 'เวรเช้า',
    evening: 'เวรบ่าย',
  },
  shiftTimeRanges: {
    night: '00:00–08:00',
    day: '08:00–16:00',
    evening: '16:00–00:00',
  },
  otShort: 'OT',
  otLabel: 'โอที (OT)',
  otModifier: '+OT',
  regularLabel: 'ปกติ',

  leaveLabels: {
    off: 'หยุด',
    vacation: 'พักร้อน',
    sick: 'ลาป่วย',
    personal: 'ลากิจ',
  },
  leaveNone: 'ไม่ระบุ',

  nav: {
    prevMonth: 'เดือนก่อนหน้า',
    nextMonth: 'เดือนถัดไป',
    today: 'วันนี้',
    prevDay: 'วันก่อนหน้า',
    nextDay: 'วันถัดไป',
    sync: 'ซิงค์',
    export: 'ส่งออก',
    settings: 'ตั้งค่า',
    switchLanguage: 'เปลี่ยนภาษา',
    toggleTheme: 'สลับธีมสี',
    switchToLight: 'เปลี่ยนเป็นธีมสว่าง',
    switchToDark: 'เปลี่ยนเป็นธีมมืด',
  },

  summary: {
    ariaLabel: 'สรุปเวรประจำเดือน',
    night: 'ดึก',
    day: 'เช้า',
    evening: 'บ่าย',
    ot: 'OT',
    off: 'หยุด',
    totalShifts: 'รวมเวร',
    totalHours: 'ชั่วโมงรวม',
    regularHours: 'ปกติ',
    otHours: 'OT',
    hoursUnit: 'ชม.',
    shiftsUnit: 'เวร',
    daysUnit: 'วัน',
  },

  paint: {
    toolbarLabel: 'เครื่องมือระบายเวรเร็ว',
    inspect: 'ดูรายละเอียด',
    off: 'วันหยุด',
    eraser: 'ยางลบ',
    otToggle: '+OT',
    otToggleAria: 'เปิดหรือปิดโหมดเวรโอทีสำหรับแปรงเวร',
    activeBannerPrefix: 'โหมดระบายเวร:',
    activeHint: 'แตะวันที่เพื่อลงเวร',
    eraserHint: 'แตะวันที่เพื่อลบเวรและวันหยุด (เก็บโน้ตไว้)',
    done: 'เสร็จสิ้น',
    undo: 'เลิกทำ',
  },

  calendar: {
    gridLabel: 'ปฏิทินตารางเวรประจำเดือน',
    todayBadge: 'วันนี้',
    hasNote: 'มีบันทึก',
    emptyDay: 'ไม่มีเวร',
    keyboardHint: 'ใช้ปุ่มลูกศรเลื่อนวันที่ และ PageUp/PageDown เพื่อเปลี่ยนเดือน',
    notesSectionTitle: 'บันทึกประจำเดือนนี้',
    notesCount: (count) => `${count} รายการ`,
    editNoteHint: 'แตะเพื่อแก้ไข',
  },

  dayDetail: {
    title: 'รายละเอียดเวรประจำวัน',
    shiftsHeading: 'เวรทำงาน (เวรละ 8 ชั่วโมง)',
    otSwitchLabel: 'นับเป็น OT',
    leaveHeading: 'วันหยุด / การลา',
    leaveCoexistHint: 'สามารถลงคู่กับเวร OT ได้กรณีถูกเรียกขึ้นเวรในวันหยุด',
    noteHeading: 'บันทึกเพิ่มเติม',
    notePlaceholder: 'หอผู้ป่วย, แลกเวร หรือบันทึกเตือนความจำ...',
    clearDay: 'ล้างวันนี้',
    close: 'ปิด',
    shiftAdded: 'เพิ่มเวรแล้ว',
    shiftRemoved: 'ลบเวรแล้ว',
    otEnabled: 'ตั้งเป็นเวร OT แล้ว',
    otDisabled: 'ยกเลิกสถานะ OT แล้ว',
    leaveUpdated: 'อัปเดตวันหยุด/การลาแล้ว',
    dayCleared: 'ล้างข้อมูลวันนี้แล้ว',
  },

  sync: {
    title: 'ซิงค์กับ Google Calendar',
    connectedAs: 'เชื่อมต่อในชื่อ',
    notConnected: 'ยังไม่ได้เข้าสู่ระบบ',
    signIn: 'เข้าสู่ระบบด้วย Google',
    signOut: 'ออกจากระบบ',
    signingIn: 'กำลังเข้าสู่ระบบ...',
    clientIdLabel: 'Google OAuth Client ID',
    clientIdPlaceholder: 'xxxx.apps.googleusercontent.com',
    saveClientId: 'บันทึก Client ID',
    clientIdSaved: 'บันทึก Client ID แล้ว',
    clientIdMissing: 'กรุณากรอก Google OAuth Web Client ID เพื่อเปิดใช้งานการซิงค์',
    setupGuideTitle: 'วิธีตั้งค่า Google OAuth Client ID',
    setupSteps: [
      'เปิด Google Cloud Console สร้างหรือเลือกโปรเจกต์ แล้วเปิดใช้งาน Google Calendar API',
      'ไปที่หน้า Google Auth Platform / OAuth consent screen (External) และเพิ่มอีเมล Gmail ของคุณใน Test users ระหว่างอยู่ในโหมด Testing (ป้องกันข้อผิดพลาด 403 access_denied)',
      'สร้าง Credentials → OAuth client ID → Web application และเพิ่ม URL ของเว็บนี้ใน Authorized JavaScript origins',
      'คัดลอก Client ID มาวางด้านล่าง (หรือกำหนด VITE_GOOGLE_CLIENT_ID ในไฟล์ .env)',
    ],
    targetCalendarLabel: 'ปฏิทินปลายทาง',
    dedicatedOption: 'ปฏิทินแยกเฉพาะ (แนะนำ)',
    dedicatedDescription:
      'สร้างปฏิทินแยกเฉพาะ (เช่น "Nurse Schedule") เพื่อไม่ให้ปนกับนัดหมายส่วนตัว',
    primaryOption: 'ปฏิทินหลัก (Primary)',
    primaryDescription:
      'ซิงค์เวรที่มีแท็กไปยังปฏิทินหลักของคุณ (ระบบจะขอสิทธิ์เพิ่มเติมเมื่อเข้าสู่ระบบ)',
    syncLeaveLabel: 'ซิงค์วันหยุด / การลาเป็นกิจกรรมตลอดวัน',
    syncMonthButton: 'ซิงค์เดือนนี้',
    syncing: 'กำลังซิงค์...',
    syncProgress: (done, total) => `กำลังซิงค์ ${done} จาก ${total} รายการ...`,
    restoreButton: 'กู้คืนข้อมูลเดือนนี้',
    restoring: 'กำลังดึงข้อมูลจากปฏิทิน...',
    restorePreviewTitle: 'ตัวอย่างข้อมูลที่จะกู้คืน',
    restorePreviewSummary: (days, shifts, leaves) =>
      `พบ ${days} วัน รวม ${shifts} เวร และวันหยุด/การลา ${leaves} วัน`,
    restoreEmpty: 'ไม่พบเวรจาก Nurse Schedule Planner ในเดือนนี้',
    restoreMerge: 'รวมกับข้อมูลในเครื่อง',
    restoreReplace: 'แทนที่เฉพาะเดือนนี้',
    restoreReplaceHint: 'แทนที่เฉพาะวันที่ในเดือนที่เลือก เดือนอื่นจะไม่ถูกลบ',
    lastSynced: 'ซิงค์ล่าสุด',
    neverSynced: 'ยังไม่เคยซิงค์',
    privacyNote: 'โทเค็น OAuth เก็บในหน่วยความจำเท่านั้น และไม่บันทึกลง localStorage',
    errors: {
      popupClosed: 'หน้าต่างเข้าสู่ระบบถูกปิดก่อนดำเนินการเสร็จสิ้น',
      popupBlocked: 'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วลองใหม่',
      missingScopes: 'ยังไม่ได้อนุญาตสิทธิ์เข้าถึง Google Calendar กรุณาติ๊กเลือกสิทธิ์ปฏิทิน',
      scriptLoadFailed: 'ไม่สามารถโหลดสคริปต์ Google Sign-In ได้ กรุณาตรวจสอบอินเทอร์เน็ต',
      oauthError: 'เข้าสู่ระบบ Google ไม่สำเร็จ กรุณาตรวจสอบ Client ID และรายชื่อ Test Users',
      networkError: 'เกิดข้อผิดพลาดเครือข่ายขณะเชื่อมต่อ Google Calendar',
      generic: 'การซิงค์ Google Calendar ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
    },
  },

  export: {
    title: 'ส่งออกและสำรองข้อมูล',
    icsSectionTitle: 'ไฟล์ปฏิทิน (.ics)',
    icsDescription: 'นำเข้าได้ทั้ง Apple Calendar, Google Calendar และ Outlook',
    icsMonth: 'ดาวน์โหลดเดือนนี้ (.ics)',
    icsAll: 'ดาวน์โหลดทั้งหมด (.ics)',
    imageSectionTitle: 'รูปภาพสำหรับแชร์และสั่งพิมพ์',
    imageDescription: 'ภาพตารางเวรโทนสว่างคมชัด เหมาะสำหรับแชร์ทาง LINE หรือพิมพ์แปะวอร์ด',
    downloadPng: 'บันทึก / แชร์รูป PNG',
    generatingPng: 'กำลังสร้างรูปภาพ...',
    printSchedule: 'พิมพ์ / บันทึก PDF',
    jsonSectionTitle: 'สำรองข้อมูลออฟไลน์ (JSON)',
    jsonDescription: 'ไฟล์สำรองข้อมูลแบบพกพา ไม่รวมข้อมูลบัญชีหรือรหัสปฏิทิน Google',
    downloadJson: 'ส่งออกไฟล์สำรอง JSON',
    importJson: 'นำเข้าไฟล์สำรอง JSON',
    importPreviewTitle: 'ตัวอย่างไฟล์สำรอง',
    importPreviewSummary: (days, shifts) => `พร้อมนำเข้า ${days} วัน รวม ${shifts} เวร`,
    importMerge: 'รวมข้อมูล',
    importReplace: 'แทนที่ทั้งหมด',
    cancel: 'ยกเลิก',
    imageFooter: 'สร้างด้วย Nurse Schedule Planner',
    errors: {
      tooLarge: 'ไฟล์สำรองข้อมูลมีขนาดเกินขีดจำกัด 1 MB',
      invalidJson: 'ไฟล์ไม่ใช่รูปแบบ JSON ที่ถูกต้อง',
      invalidSchema: 'โครงสร้างไฟล์สำรองไม่ถูกต้องหรือมีข้อมูลวันที่ไม่สมบูรณ์',
      pngFailed: 'ไม่สามารถสร้างรูปภาพตารางเวรได้',
    },
  },

  settings: {
    title: 'ตั้งค่า',
    languageLabel: 'ภาษา',
    languageEn: 'English',
    languageTh: 'ไทย',
    themeLabel: 'ธีมสี',
    themeSystem: 'ตามระบบ',
    themeLight: 'สว่าง',
    themeDark: 'มืด',
    themeCurrentlyLight: 'ตามระบบ (ตอนนี้สว่าง)',
    themeCurrentlyDark: 'ตามระบบ (ตอนนี้มืด)',
    weekStartLabel: 'วันเริ่มต้นสัปดาห์',
    weekStartSunday: 'วันอาทิตย์',
    weekStartMonday: 'วันจันทร์',
    syncSectionTitle: 'การตั้งค่า Google Calendar',
    calendarNameLabel: 'ชื่อปฏิทินแยกเฉพาะ',
    tagPrefixLabel: 'คำนำหน้าชื่อเวรในปฏิทิน',
    clientIdLabel: 'Google OAuth Client ID (กำหนดเอง)',
    dangerZoneTitle: 'จัดการข้อมูล',
    clearMonthButton: 'ล้างข้อมูลเดือนนี้',
    clearMonthConfirmTitle: 'ล้างข้อมูลเวรทั้งหมดในเดือนนี้?',
    clearMonthConfirmDesc:
      'เวร วันหยุด และบันทึกทั้งหมดในเดือนนี้จะถูกลบ สามารถกดเลิกทำได้ทันทีหลังลบ',
    resetAllButton: 'รีเซ็ตข้อมูลทั้งหมด',
    resetAllConfirmTitle: 'รีเซ็ตข้อมูลตารางเวรทั้งหมด?',
    resetAllConfirmDesc:
      'ตารางเวรที่บันทึกไว้ทุกเดือนจะถูกลบ สามารถกดเลิกทำได้ทันทีหลังลบ',
    confirm: 'ยืนยัน',
    cancel: 'ยกเลิก',
  },

  common: {
    close: 'ปิด',
    cancel: 'ยกเลิก',
    save: 'บันทึก',
    done: 'เสร็จสิ้น',
    undo: 'เลิกทำ',
    loading: 'กำลังโหลด...',
  },

  toast: {
    undone: 'เลิกทำรายการล่าสุดแล้ว',
    dayCleared: 'ล้างข้อมูลวันแล้ว',
    dayErased: 'ลบเวรและวันหยุดแล้ว (เก็บโน้ตไว้)',
    monthCleared: (count) => `ล้างข้อมูลแล้ว ${count} วันในเดือนนี้`,
    allDataReset: 'ล้างข้อมูลตารางเวรทั้งหมดแล้ว',
    importedDays: (count) => `นำเข้าข้อมูลแล้ว ${count} วัน`,
    restoredDays: (count) => `กู้คืนข้อมูลแล้ว ${count} วันจาก Google Calendar`,
    icsDownloaded: 'ดาวน์โหลดไฟล์ปฏิทิน (.ics) แล้ว',
    jsonDownloaded: 'ดาวน์โหลดไฟล์สำรอง JSON แล้ว',
    pngSaved: 'บันทึกรูปภาพตารางเวรแล้ว',
    pngShared: 'แชร์รูปภาพตารางเวรแล้ว',
    storageError:
      'ไม่สามารถบันทึกลงพื้นที่จัดเก็บของเบราว์เซอร์ได้ การเปลี่ยนแปลงจะอยู่เฉพาะเซสชันนี้',
    syncSummary: (created, updated, deleted, failed) => {
      const base = `ซิงค์สำเร็จ: เพิ่ม ${created}, อัปเดต ${updated}, ลบ ${deleted}`;
      return failed > 0 ? `${base} (ไม่สำเร็จ ${failed})` : base;
    },
  },
};

const WEEKDAYS_EN: readonly WeekdayLabel[] = [
  { short: 'Sun', long: 'Sunday' },
  { short: 'Mon', long: 'Monday' },
  { short: 'Tue', long: 'Tuesday' },
  { short: 'Wed', long: 'Wednesday' },
  { short: 'Thu', long: 'Thursday' },
  { short: 'Fri', long: 'Friday' },
  { short: 'Sat', long: 'Saturday' },
];

const WEEKDAYS_TH: readonly WeekdayLabel[] = [
  { short: 'อา.', long: 'วันอาทิตย์' },
  { short: 'จ.', long: 'วันจันทร์' },
  { short: 'อ.', long: 'วันอังคาร' },
  { short: 'พ.', long: 'วันพุธ' },
  { short: 'พฤ.', long: 'วันพฤหัสบดี' },
  { short: 'ศ.', long: 'วันศุกร์' },
  { short: 'ส.', long: 'วันเสาร์' },
];

export function getTranslations(lang: Language): TranslationStrings {
  return lang === 'th' ? TH_TRANSLATIONS : EN_TRANSLATIONS;
}

/**
 * Formats a (year, month) heading consistently without UTC day-drift:
 * - `th`: Buddhist Era (`ธันวาคม 2569`)
 * - `en`: Gregorian (`December 2026`)
 */
export function formatMonthYear(year: number, month: number, lang: Language): string {
  const utcNoon = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0));
  const locale = lang === 'th' ? 'th-TH-u-ca-buddhist' : 'en-US-u-ca-gregory';
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcNoon);
}

/**
 * Formats a validated ISO `YYYY-MM-DD` dateKey into a full localized date string
 * without local timezone drift (e.g. "Tuesday, December 15, 2026" / "วันอังคารที่ 15 ธันวาคม 2569").
 */
export function formatFullDate(dateKey: string, lang: Language): string {
  const plainDate = parseDateKey(dateKey);
  const utcNoon = new Date(Date.UTC(plainDate.year, plainDate.month - 1, plainDate.day, 12, 0, 0));
  const locale = lang === 'th' ? 'th-TH-u-ca-buddhist' : 'en-US-u-ca-gregory';
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcNoon);
}

/**
 * Formats a validated ISO `YYYY-MM-DD` dateKey into a compact localized date string
 * without local timezone drift (e.g. "10 Dec" / "10 ธ.ค.").
 */
export function formatShortDate(dateKey: string, lang: Language): string {
  const plainDate = parseDateKey(dateKey);
  const utcNoon = new Date(Date.UTC(plainDate.year, plainDate.month - 1, plainDate.day, 12, 0, 0));
  const locale = lang === 'th' ? 'th-TH-u-ca-buddhist' : 'en-GB-u-ca-gregory';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(utcNoon);
}

/**
 * Returns the 7 weekday labels ordered starting on Sunday (0) or Monday (1).
 */
export function getWeekdayLabels(lang: Language, weekStartsOn: WeekStartsOn): WeekdayLabel[] {
  const source = lang === 'th' ? WEEKDAYS_TH : WEEKDAYS_EN;
  if (weekStartsOn === 1) {
    return [...source.slice(1), source[0]];
  }
  return [...source];
}

/**
 * Auto-detects the initial UI language from `navigator.language`.
 * Returns `'th'` when the browser locale starts with `th`, otherwise `'en'`.
 */
export function detectInitialLanguage(): Language {
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    if (navigator.language.toLowerCase().startsWith('th')) {
      return 'th';
    }
  }
  return 'en';
}
