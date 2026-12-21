---

layout: default
permalink: /privacy/
title: Privacy Policy
---

# Privacy Policy

**Effective Date:** December 20, 2026
**App:** Kairos-Pomodoro
**Version:** 1.0.0 (Android) · 1.8.0 (desktop)
**Platforms:** Android, macOS, Windows, Linux

---

## Introduction

Kairos-Pomodoro is a **local-first focus timer** built with Tauri, available as an Android app on Google Play and as a desktop app for macOS, Windows, and Linux. We believe your productivity data belongs to you — and only you. This policy explains how (or rather, how little) we interact with your personal information.

---

## Data Collection

**We do not collect, transmit, or share any of your personal data — on any platform.**

Kairos-Pomodoro operates entirely on your device. There is:

- ❌ No user accounts or sign-in
- ❌ No analytics or telemetry services
- ❌ No tracking cookies or identifiers
- ❌ No cloud synchronization
- ❌ No advertising
- ❌ No third-party data sharing

### On Android

The Android app makes **zero network requests**. It does not check for updates, fetch fonts, contact any server, or transmit anything at all — the release build does not even declare the INTERNET permission. Everything below about the optional update check applies to the desktop versions only.

### On Desktop

The app does not send your data anywhere. Its only outbound request is the optional update check described below, which asks GitHub for version metadata and transmits none of your content.

---

## Local Storage

All of your data is stored **locally on your device** using SQLite (`Kairos-Pomodoro.db`). This includes:

| Data Type      | Description                                                    |
| -------------- | -------------------------------------------------------------- |
| **Tasks**      | Task names, estimated/completed pomodoros, archive status      |
| **Sessions**   | Focus session records, duration, completion status, timestamps |
| **Categories** | Custom category names and color preferences                    |
| **Settings**   | App preferences (timer durations, notifications, theme)        |
| **Journal**    | Your free-form daily reflections                               |
| **Badges**     | Locally computed achievements                                  |

This database file resides within your system's standard application data directory managed by the operating system. It never leaves your device.

---

## Notifications & Alarms (Android)

Kairos sends **one local notification** when a focus session or break reaches its deadline, so you don't have to watch the screen. The alert is scheduled as a local exact alarm and displayed by Android itself; it carries no data off the device and is never sent through any push service. Notification permission is optional — declining it never limits the timer, which always reconciles your session against its deadline when you return to the app.

---

## Third-Party Services

### GitHub Releases (Desktop App Updates Only)

The **desktop** versions check for updates via GitHub Releases (`github.com/shakibdshy/kairos-pomodoro`). This process:

- Only retrieves **version metadata** to determine if an update is available.
- Does **not** transmit any user data, usage statistics, or identifiable information.
- Is optional — turn it off with **Settings → General → Updates → Automatic update checks**. Checking manually stays available when it is off.

The **Android** app performs no update check of any kind.

### Fonts

The interface fonts ship inside the application bundle on every platform. Text renders from bundled files, so no request is made to a third-party font service and the app looks the same with no network connection.

### Open Source Libraries

Kairos-Pomodoro uses open-source libraries (React, Zustand, Recharts, Framer Motion, Lucide, Tailwind CSS, and the Tauri framework). All of them run locally; none of them initiate external network requests for data collection purposes. On Android, no outbound network request is possible at all.

---

## Your Rights & Control

You have **full control** over your data at all times:

1. **View Your Data** — Your SQLite database file can be inspected with any SQLite browser tool.

2. **Export Your Data** — Desktop: export a backup file from **Settings → Backup & Restore**, or copy the database file from your system's app data directory. Android: the data is on your device; backup export is planned for a future release.

3. **Delete Your Data** — Navigate to **Settings → Privacy & Data → Clear All Data** to permanently delete all tasks, sessions, categories, and settings from local storage.

4. **Uninstall** — Removing the app removes the application binary and, on Android, its local data with it.

---

## Children's Privacy

Kairos-Pomodoro does not knowingly collect any personal information from anyone, including children. Since the app stores all data locally and transmits no personal information, this policy applies equally to users of all ages.

---

## Changes to This Policy

If we ever change how Kairos-Pomodoro handles data (for example, if optional cloud sync is added in a future version), we will:

1. Update this document clearly and prominently.
2. Make any new data collection **opt-in** and transparent before it is enabled.
3. Announce changes through our release notes.

---

## Contact

If you have questions about this Privacy Policy or how Kairos-Pomodoro handles your data, you can reach us through the [GitHub repository](https://github.com/shakibdshy/kairos-pomodoro/issues).
