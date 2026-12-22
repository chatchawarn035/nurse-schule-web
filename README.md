# Nurse Schedule Planner (`nurse-schule-web`)

A mobile-first, offline-capable Progressive Web App (PWA) built for nurses to plan, review, export, and optionally sync rotating 8-hour shift schedules to Google Calendar.

---

## Features

- **Calendar-First Mobile & Desktop Workspace**: Clean monthly calendar grid with roving-`tabindex` keyboard navigation (`←`/`→`/`↑`/`↓`, `Home`/`End`, `PageUp`/`PageDown`), distinct color + icon shift badges, and responsive 390px mobile + 1280px desktop layouts.
- **Fixed 8-Hour Rotating Shifts + Multi-Shift & OT Support**:
  - **Night / ดึก (`N` / `ด`)**: `00:00–08:00`
  - **Day / เช้า (`D` / `ช`)**: `08:00–16:00`
  - **Evening / บ่าย (`E` / `บ`)**: `16:00–00:00` (cleanly rolls over to `00:00` the next day in `.ics` and Google Calendar exports)
  - Supports double/triple shifts per day, per-shift **OT (Overtime)** toggles, **Day Off / Leave** tags (`Off`, `Vacation`, `Sick`, `Personal` — coexists with OT shifts when called in), and per-day notes.
- **Quick Paint Mode & Day Detail Sheet**:
  - **Quick Paint Bar** (bottom-docked on mobile, inline on desktop): select `Night`, `Day`, or `Evening` + optional `+OT` modifier, `Off`, or `Eraser` (preserves written notes) and tap dates rapidly, with 1-tap **Undo**.
  - **Day Detail Sheet**: tap any date in Inspect mode to manage shifts, OT toggles, leave tags, and notes with Prev/Next day navigation.
- **Monthly Summary Bar**: Instant Night / Day / Evening / OT / Off counts plus total scheduled hours (regular + OT breakdown).
- **Local-First Offline Storage & PWA**: Works immediately with zero sign-in using browser `localStorage` (`nurse_schedule_v1`) with cross-tab sync and offline caching via `vite-plugin-pwa`.
- **Offline Export, Backup & Share**:
  - **RFC 5545 `.ics`** calendar export (current month or all shifts) for Apple Calendar, Google Calendar, and Outlook.
  - **2× Canvas PNG Image** export (crisp light-theme card ready for LINE sharing) and **1-page A4 landscape Print / PDF** layout.
  - **Portable JSON Backup & Restore** (strips device/account sync IDs; supports Merge and Replace).
- **Optional Google Sign-In & Separated Google Calendar Sync**:
  - Pure client-side OAuth 2.0 via **Google Identity Services (GIS)** — no backend required, tokens stay in memory only.
  - Auto-creates and syncs to a dedicated secondary calendar named **"Nurse Schedule"** (easy one-tap toggle in Google Calendar), or optionally targets your Primary calendar.
  - Tags every event with `extendedProperties.private` metadata so sync/restore only touches events created by this app.
- **Bilingual (`EN` / `ไทย`) & Light/Dark Theme**: Instant header language switcher (Buddhist Era `พ.ศ.` in Thai mode, Gregorian in English mode) and system-default Light/Dark theme with 3-state Settings selector.

---

## Local Development

### Prerequisites

- Node.js 20+ and npm

### Commands

```bash
# Install dependencies
npm install

# Start Vite dev server
npm run dev

# Run TypeScript typecheck
npm run typecheck

# Run Vitest unit & component tests
npm test

# Build production bundle (includes PWA manifest & service worker)
npm run build

# Preview production build locally
npm run preview
```

---

## Static Deployment (GitHub Pages / Vercel / Cloudflare Pages)

The app is a pure client-side static build (`dist/`) and uses `VITE_BASE_PATH` (default `./`) so it deploys cleanly both at root domains and subpaths.

- **Vercel / Cloudflare Pages**:
  - Build command: `npm run build`
  - Output directory: `dist`
  - Optional environment variable: `VITE_GOOGLE_CLIENT_ID=<your-web-client-id>`
- **GitHub Pages** (e.g., `https://<username>.github.io/nurse-schule-web/`):
  ```bash
  VITE_BASE_PATH=/nurse-schule-web/ npm run build
  ```
  Publish the generated `dist/` folder to GitHub Pages.

---

## Optional: Setting Up Google Calendar Sync (OAuth 2.0 Client ID)

All local features (planning, `.ics`, PNG/Print, JSON backup, PWA) work without any Google setup. To enable direct **Sync to Google Calendar** and **Restore from Google Calendar**:

1. **Create a Google Cloud Project & Enable the API**
   - Open [Google Cloud Console](https://console.cloud.google.com/).
   - Create or select a project.
   - Go to **APIs & Services → Library**, search for **Google Calendar API**, and click **Enable**.

2. **Configure the OAuth Consent Screen & Add Test Users**
   - Go to **Google Auth Platform → Branding / Audience** (or **APIs & Services → OAuth consent screen**).
   - Choose **External** user type and complete the required app name and contact email fields.
   - **Important (Testing mode)**: Under **Audience → Test users**, add your own Gmail address (and any colleague's Gmail who will use the app while it remains in Testing mode). Without this step, Google Sign-In returns **`403 access_denied`**.

3. **Create a Web Application OAuth Client ID**
   - Go to **Google Auth Platform → Clients** (or **APIs & Services → Credentials → Create Credentials → OAuth client ID**).
   - Select **Web application**.
   - Under **Authorized JavaScript origins**, add every origin where you run the app (no trailing slash), for example:
     - `http://localhost:5173` (local dev)
     - `https://your-site.vercel.app` or `https://<username>.github.io` (production)
   - Click **Create** and copy the generated Client ID (`xxxx.apps.googleusercontent.com`).

4. **Configure the Client ID in the App**
   - **Option A (`.env` file)**: Copy `.env.example` to `.env` and set:
     ```env
     VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
     ```
   - **Option B (In-App)**: Open **Sync** or **Settings** in the app and paste your Client ID directly (stored locally in your browser).

### Least-Privilege Scopes Used

- **Dedicated Calendar Mode (Default)**: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/calendar.app.created`, `https://www.googleapis.com/auth/calendar.calendarlist.readonly`.
- **Primary Calendar Mode (Opt-In)**: Incrementally requests `https://www.googleapis.com/auth/calendar.events.owned` only if you choose to sync directly to your Primary calendar.
- OAuth access tokens remain strictly in browser memory for the current session and are never persisted to `localStorage`.