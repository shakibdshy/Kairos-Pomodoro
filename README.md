# Kairos-Pomodoro

<p align="center">
  <img src="./kairos-banner.png" alt="Kairos-Pomodoro Banner" width="800" />
</p>

<p align="center">
  <a href="https://github.com/shakibdshy/Kairos-Pomodoro/releases"><img alt="GitHub release" src="https://img.shields.io/github/v/release/shakibdshy/Kairos-Pomodoro?style=flat-square&label=Release&color=blueviolet"></a>
  <a href="https://github.com/shakibdshy/Kairos-Pomodoro/actions/workflows/release.yml"><img alt="CI Status" src="https://github.com/shakibdshy/Kairos-Pomodoro/actions/workflows/release.yml/badge.svg?style=flat-square"></a>
  <a href="https://github.com/shakibdshy/Kairos-Pomodoro/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/shakibdshy/Kairos-Pomodoro?style=flat-square&label=Stars&color=yellow"></a>
  <a href="https://github.com/shakibdshy/Kairos-Pomodoro/blob/main/LICENSE"><img alt="License" src="https://img.shields.io/github/license/shakibdshy/Kairos-Pomodoro?style=flat-square&label=License&color=green"></a>
  <a href="https://github.com/shakibdshy/Kairos-Pomodoro"><img alt="Platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey?style=flat-square"></a>
  <a href="https://github.com/shakibdshy/Kairos-Pomodoro"><img alt="Built with" src="https://img.shields.io/badge/built%20with-Tauri%20%7C%20React%20%7C%20TypeScript-61DAFB?style=flat-square"></a>
</p>

<br />

<h1 align="center">Demo</h1>

<p align="center">
  <img src="./public/doc/video/Kairos_Demo.gif" alt="Kairos-Pomodoro Demo" width="720" />
</p>

<h1 align="center">Download</h1>

### Homebrew (macOS Apple Silicon)

```bash
brew tap shakibdshy/kairos-pomodoro https://github.com/shakibdshy/Kairos-Pomodoro
brew install --cask kairos-pomodoro
```

To update later, run:

```bash
brew upgrade --cask kairos-pomodoro
```

The cask is maintained in this repository and supports Apple Silicon Macs, matching
the macOS build published in each stable GitHub release.

> **Note:** the app is not signed with an Apple Developer certificate, so macOS blocks
> the first launch — including apps installed with Homebrew. Approve it once via
> **System Settings → Privacy & Security → Open Anyway** (see the
> [macOS Installation Guide](#-macos-installation-guide)). After a `brew upgrade` you
> may need to approve the new version once more.

<p align="center">
  <a href="https://github.com/shakibdshy/Kairos-Pomodoro/releases/latest">
    <img alt="Download for macOS" src="https://img.shields.io/badge/macOS-Apple%20Silicon-000?style=for-the-badge&logo=apple&logoColor=white">
  </a>
  <a href="https://github.com/shakibdshy/Kairos-Pomodoro/releases/latest">
    <img alt="Download for Windows" src="https://img.shields.io/badge/Windows-x64%20Setup-0078D6?style=for-the-badge&logo=windows&logoColor=white">
  </a>
  <a href="https://github.com/shakibdshy/Kairos-Pomodoro/releases/latest">
    <img alt="Download for Linux" src="https://img.shields.io/badge/Linux-AppImage-FCC624?style=for-the-badge&logo=linux&logoColor=black">
  </a>
</p>

<p align="center">
  <a href="https://www.producthunt.com/products/kairos-pomodoro?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-kairos-pomodoro" target="_blank" rel="noopener noreferrer">
    <img alt="Kairos‑Pomodoro - Focus, track tasks & analyze — local‑first productivity tool | Product Hunt" width="250" height="54" src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1132194&theme=light&t=1777528692255">
  </a>
</p>

<p align="center">
  <sup><strong>v1.8.0</strong> &nbsp;·&nbsp; MIT Licensed &nbsp;·&nbsp; <a href="#getting-started">Build from source →</a></sup>
</p>

## 🆕 What's New in v1.8.0

Current release highlights, all present in the codebase:

- **Focus Mode, fixed** — START FOCUS enters app-level Focus Mode: sidebar and chrome hide, the countdown centres inside the existing window, and the OS window is never forced fullscreen
- **Safer restore** — backup columns and value types are validated before restore, an automatic snapshot is taken first, partial failures are reported honestly, and files from newer versions are refused
- **Guarded Clear All Data** — confirmation lists what will be deleted, offers to export first, and reports partial wipes instead of claiming success
- **Trustworthy migrations** — a migration version is recorded only after every statement succeeds, previously failed migrations are repaired, and databases from newer builds are refused
- **Accurate focused time** — durations are derived from the clock with paused and suspended time excluded, including overtime and across sleep
- **One record per session** — skip, reset, and phase changes resolve the single started session; long breaks require a completed focus session
- **Fully offline typography** — Manrope and EB Garamond ship in the app bundle, with no third-party font requests
- **Switchable update checks** — automatic update checks can be turned off in Settings → General → Updates
- **Dependency security fixes** — dependency upgrades clear all 51 audit advisories (17 high), including react-router, Vite, Vitest, and Tauri plugins
- **Clean lint baseline** — all 107 warnings fixed and Biome rules restored to full severity
- **Hardened CI** — real-SQLite migration and restore tests, Biome lint and format gates, Rust compilation checks, and dependency audits
- **Store listing assets** — Windows Store manifest and listing metadata added under `listing/` and `scripts/`

## 🍎 macOS Installation Guide

> Prefer Homebrew? Run `brew tap shakibdshy/kairos-pomodoro https://github.com/shakibdshy/Kairos-Pomodoro && brew install --cask kairos-pomodoro`.

> **Important:** Kairos-Pomodoro is not signed with an Apple Developer certificate (it's free & open source). macOS will show a security warning on first launch. Follow these steps to open the app:

### Step 1: Download & Install

Download the `.dmg` file for macOS (Apple Silicon), open it, and drag **Kairos-Pomodoro** into your **Applications** folder.

<p align="center">
  <img src="./public/doc/install.png" alt="Step 1: Drag to Applications" width="520" />
</p>

### Step 2: First Launch — Security Warning

When you try to open Kairos-Pomodoro for the first time, you may see this warning:

<p align="center">
  <img src="./public/doc/kairos-not-opend.png" alt="Step 2: Security warning dialog" width="480" />
</p>

**Don't click "Move to Trash"!** This is normal for unsigned apps distributed outside the Mac App Store.

### Step 3: Allow the App

There are three ways to get past this check:

#### Method A: System Settings → Open Anyway (works on all macOS versions)

1. Try to open Kairos-Pomodoro once and dismiss the warning with **Done**
2. Open **System Settings → Privacy & Security**
3. Scroll down to the **Security** section
4. You'll see a message about Kairos-Pomodoro being blocked
5. Click **"Open Anyway"**

<p align="center">
  <img src="./public/doc/privary-and-security.png" alt="Method A: System Settings Open Anyway" width="560" />
</p>

#### Method B: Right-Click → Open (macOS 14 or earlier)

Instead of double-clicking, **right-click** on Kairos-Pomodoro in your Applications folder and select **"Open"**. You'll see this dialog — click **"Open Anyway"**. Recent macOS versions (Sequoia and later) removed this shortcut — use Method A instead.

<p align="center">
  <img src="./public/doc/open-anyway.png" alt="Method B: Right-click Open Anyway" width="460" />
</p>

#### Method C: Terminal (one command)

```bash
xattr -cr /Applications/Kairos-Pomodoro.app
```

### Step 4: Done!

After clicking "Open Anyway" once, Kairos-Pomodoro will launch normally from now on. You won't see this warning again unless you update to a new version.

> **Why does this happen?** Apple requires all apps to be code-signed by an Apple Developer ($99/year) or distributed through the Mac App Store. As a free open-source project, Kairos-Pomodoro uses ad-hoc signing which is safe but triggers Gatekeeper's initial warning. This is standard practice for most Tauri/Electron apps on GitHub.

---

## What Kairos-Pomodoro Does

Kairos-Pomodoro is designed around focused work sessions and local-first productivity tracking.
It combines a Pomodoro-style timer, task tracking, local analytics, calendar-style
session history, desktop notifications, tray/menubar updates, and local SQLite
storage in one app.

This README is written for developers and contributors who want to:

- understand what the app does
- run the project locally
- build the desktop app
- know where the important code lives

Core features currently present in the codebase:

- Focus timer with `work`, `short break`, and `long break` phases
- Adjustable durations for each timer phase
- Overtime flow after a session completes
- Task management with Pomodoro estimates and progress tracking
- Categories and intentions linked to sessions (including free-text intentions)
- Daily and weekly analytics, plus all-time stats
- Productivity score, streaks, and achievement badges
- Weekly calendar timeline of completed sessions
- Time-blocking: plan focus blocks on the calendar and start sessions from them
- Journal for free-form daily reflections
- Custom color theme presets (Sahara, Forest, Ocean, Mono) with light/dark/system mode
- Local backup & restore (JSON export/import)
- Desktop notifications and sound alerts
- Global shortcut support
- Tray/menubar integration
- Local SQLite persistence

## Tech Stack

- Tauri 2
- React 19
- TypeScript
- Vite 7
- Tailwind CSS 4
- Zustand
- Recharts
- SQLite via `@tauri-apps/plugin-sql`
- Bun for JavaScript package management and scripts
- Rust for the native Tauri layer

## Prerequisites

Before running Kairos-Pomodoro, install the following:

1. `Bun`
2. `Rust`
3. Tauri system dependencies for your OS

### 1. Install Bun

Use the official guide:

- [https://bun.sh/docs/installation](https://bun.sh/docs/installation)

Check that Bun is installed:

```bash
bun --version
```

### 2. Install Rust

Use the official installer:

- [https://www.rust-lang.org/tools/install](https://www.rust-lang.org/tools/install)

Check that Rust is installed:

```bash
rustc --version
cargo --version
```

### 3. Install Tauri Prerequisites

Tauri needs extra OS-level dependencies depending on your platform.
Follow the official Tauri prerequisites guide:

- [https://v2.tauri.app/start/prerequisites/](https://v2.tauri.app/start/prerequisites/)

Common examples:

- macOS: Xcode Command Line Tools
- Windows: Microsoft C++ Build Tools / WebView2 requirements
- Linux: WebKitGTK and related desktop packages

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/shakibdshy/Kairos-Pomodoro.git
cd Kairos-Pomodoro
```

### 2. Install dependencies

```bash
bun install
```

### 3. Start the app in development mode

```bash
bun run tauri dev
```

What this does:

- starts the Vite dev server on `http://localhost:1420`
- launches the Tauri desktop shell
- reloads the frontend during development

## Available Scripts

From the project root:

```bash
bun run dev
```

Starts the Vite frontend only.

```bash
bun run build
```

Builds the frontend into `dist/`.

```bash
bun run tauri dev
```

Runs the full desktop app in development.

```bash
bun run tauri build
```

Builds packaged desktop binaries/installers through Tauri.

```bash
bun run test
```

Runs the unit/component test suite (Vitest) over `src/test/`.

```bash
bun run test:watch
```

Runs Vitest in watch mode.

```bash
bun run typecheck
```

Type-checks the app with `tsc --noEmit`.

```bash
bun run typecheck:e2e
```

Type-checks the e2e sources against `tsconfig.e2e.json`.

```bash
bun run test:e2e
```

Runs the Playwright end-to-end suite in `e2e/` (it starts the dev server automatically in the browser-mock mode below).

### Browser-mock mode

```bash
E2E=true bun run dev
```

Renders the full UI in a plain browser with mock data. With `E2E=true`, `vite.config.ts` injects a `window.__TAURI_INTERNALS__` stub and aliases the Tauri plugins (SQL, core API, events, notifications) to the mocks in `e2e/mocks/*`, so no Tauri shell or real SQLite is required. This is the mode Playwright uses for `bun run test:e2e`.

> Without `E2E=true`, opening the Vite dev URL in a plain browser (outside the Tauri shell) shows a "Failed to initialize database" screen — that is expected, since the Tauri SQL plugin is not available there. Run `bun run tauri dev` for the real desktop app.

## First Run Behavior

On startup, the app:

1. initializes the local SQLite database
2. creates the required tables if they do not exist
3. loads saved settings
4. loads tasks
5. checks notification permission status

Current first-run note:

- if there are no tasks yet, the UI seeds a few example tasks automatically

## Data Storage

Kairos-Pomodoro stores data locally using SQLite through Tauri's SQL plugin.

Database details:

- database file name: `Kairos-Pomodoro.db`
- storage model: local-only
- backend: SQLite

Main persisted data:

- tasks
- sessions
- settings
- categories
- presets
- time_blocks (planned calendar focus blocks)
- journal_entries (free-form daily reflections)
- simple schema version metadata

No external backend or cloud service is configured in this codebase.

## Privacy

Everything stays on your device: no accounts, no analytics, no ads, and the
Android app makes no network requests at all. The desktop app's only outbound
call is the optional update check. Read the full
[privacy policy](https://shakibdshy.github.io/Kairos-Pomodoro/privacy) —
also linked from the in-app Privacy & Data settings — or browse it in the
repository as [PRIVACY.md](PRIVACY.md).

## Project Structure

```text
Kairos-Pomodoro/
├── src/                 # React frontend
│   ├── app/             # App shell, router, providers
│   ├── components/      # UI, layouts, settings, task/timer/calendar pieces
│   ├── features/        # Zustand stores and system integrations
│   ├── lib/             # DB, notifications, helpers, constants
│   ├── pages/           # Top-level routes
│   └── test/            # Vitest unit/component tests (+ helpers/)
├── e2e/                 # Playwright end-to-end specs
│   └── mocks/           # Tauri plugin mocks for the browser-mock mode
├── src-tauri/           # Native Tauri/Rust app
│   ├── src/
│   │   ├── commands/    # Native commands (hotkey, menubar)
│   │   ├── lib.rs       # Tauri setup and plugin registration
│   │   └── main.rs      # Native entry point
│   └── tauri.conf.json  # Tauri app config
├── public/              # Static assets
├── package.json         # Frontend scripts and dependencies
└── bun.lock             # Bun lockfile
```

## Main Frontend Routes

Defined in the router:

- `/` - timer dashboard
- `/tasks` - task management
- `/calendar` - weekly session timeline + time-blocking
- `/analytics` - focus analytics, streaks, score, badges
- `/journal` - daily reflections and session notes
- `/settings` - app settings (including theme, backup & restore)
- `/onboarding` - onboarding flow

## Key Files

Useful files to read first:

- `package.json` - scripts and JavaScript dependencies
- `vite.config.ts` - Vite config and dev server port
- `src/app/providers.tsx` - app initialization flow
- `src/lib/db/` - SQLite schema, queries, and migrations (one file per aggregate)
- `src/features/timer/use-timer-store.ts` - timer logic
- `src/features/tasks/use-task-store.ts` - task state management
- `src/features/settings/use-settings-store.ts` - persisted settings
- `src-tauri/src/lib.rs` - native plugin setup, tray, and commands
- `src-tauri/tauri.conf.json` - Tauri build/dev settings

## Desktop Integrations

Native integrations currently wired into the app include:

- tray icon
- menubar/tray title updates during active sessions
- global shortcut registration
- notifications
- autostart plugin registration
- window state persistence
- local SQLite access

Default global shortcut in the codebase:

- `CommandOrControl+Alt+S`

Frontend keyboard shortcuts shown in the app:

- `Cmd/Ctrl + Enter` - start or pause timer
- `Cmd/Ctrl + R` - reset timer
- `Cmd/Ctrl + F` - finish session
- `Escape` - close modal

## Development Notes

Important implementation details discovered from the current codebase:

- the frontend uses `HashRouter`, which fits desktop app routing well
- Vite runs on port `1420`
- the Tauri config runs `bun run dev` before launching the desktop shell
- the app uses local Zustand stores rather than a remote API
- analytics export buttons are present in the UI but currently disabled
- the privacy screen says all data is local, which matches the current implementation
- session-duration limits live in `src/lib/duration-limits.ts` and nowhere else; the settings inputs, preset editor, and timer duration field all read their ceiling from it. Raise a limit there, not at an individual input.

## Known Gaps And Caveats

These are useful to know before extending the project:

- the README reflects the current implementation, not a planned roadmap
- some analytics/export actions are visible in the UI but not active
- macOS builds are ad-hoc signed (no Apple Developer certificate), so users see a Gatekeeper warning on first launch — see the installation guide above

## Verified Commands

The frontend production build was verified successfully with:

```bash
bun run build
```

The build currently completes, but Vite reports a large JavaScript chunk warning.
This does not block the build, but it is a good future optimization target.

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/)
- [Tauri VS Code Extension](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode)
- [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

## Troubleshooting

### Tauri app does not start

Check:

- `bun install` has been run
- Rust is installed correctly
- Tauri prerequisites for your OS are installed

### Notifications do not appear

Check:

- your OS notification permissions
- app notification permission in system settings
- the in-app notification settings

### Build works but desktop packaging fails

This usually means an OS-level Tauri dependency is missing.
Recheck the official prerequisites:

- [https://v2.tauri.app/start/prerequisites/](https://v2.tauri.app/start/prerequisites/)

## Contribution Workflow

Basic local workflow:

```bash
bun install
bun run tauri dev
```

Before shipping changes:

```bash
bun run build
```

## License

This project is licensed under the MIT License — see the [LICENSE](./LICENSE) file.

You are free to use, modify, and distribute this software, including commercially.
Premium support options may be offered separately in the future.
