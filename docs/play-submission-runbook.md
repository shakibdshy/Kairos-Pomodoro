# Google Play submission runbook — Kairos-Pomodoro 1.0.0 (Android)

Owner-executable checklist for taking the app from this repository to Google
Play Internal testing, the 12-tester closed test, and Production. Every
expected answer is recorded in `docs/play-console-declarations.md`; evidence
links are listed here as they are produced.

## 0. Prerequisites (once)

- [ ] **Play Console developer account** exists (personal, created after
      13 Nov 2023 → closed-testing requirement applies).
- [ ] **Developer verification** completed in Play Console (identity
      verification for personal accounts). _Deadline pressure: Google's
      Android developer verification rollout is mandatory from 2027-01-01 —
      do this first._ Evidence: verification status screenshot.
- [ ] **Paid vs free:** the app ships **free** — no merchant account needed.
- [ ] Toolchain for local builds: JDK 17 (`/opt/homebrew/opt/openjdk@17`),
      Android SDK (`/opt/homebrew/share/android-commandlinetools`), NDK
      29.0.13846066, Rust android targets, `bun`.
- [ ] Upload keystore exists at `~/kairos-release-keys/kairos-upload.keystore`
      with credentials in `credentials.txt` in the same folder (**outside the
      repo, never commit it**). Back both files up (password manager +
      encrypted copy) — losing the upload key means a Play App Signing key
      reset.

## 1. Create the app in Play Console

- [ ] All apps → **Create app**.
- [ ] App name: `Kairos-Pomodoro` · Default language: `en-US` ·
      **App or game: App** · **Free or paid: Free** ·
      **App: this app is available to all users? yes (no EEA/UK restrictions
      here — countries are set later)**.
- [ ] Declarations: **no** content rating issues yet (answer IARC in step 4);
      accept the Developer Program Policies and US export compliance.
- [ ] Package name must land as `com.kairos.pomodoro.app` — it is fixed by
      the first upload, so upload the AAB from step 2 before touching any
      "change package name" idea later.

## 2. Build and upload the signed AAB to Internal testing

- **Launcher icons (do this before building):** checked-in Android resources
  live under `src-tauri/gen/android/app/src/main/res/mipmap-*` (adaptive icon
  XML in `mipmap-anydpi-v26/`). `tauri android build` does **not** regenerate
  them from `src-tauri/icons/`. After changing the brand icon, generate into
  a temporary directory outside `src-tauri` (Tauri writes into the existing
  res folder when the output is inside the project), copy the generated
  `android/mipmap-*` folders and `values/ic_launcher_background.xml` into the
  res folder (keep `mipmap-anydpi-v26/ic_launcher_round.xml`), and clean up
  before running the build command:
  `tmp_icons="$(mktemp -d)" && bunx tauri icon src-tauri/icons/icon.png -o "$tmp_icons"`
  then copy from `"$tmp_icons/android/"` and `rm -rf "$tmp_icons"`. If you
  regenerate icons after a build, rebuild the AAB before uploading it.

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export NDK_HOME="$ANDROID_HOME/ndk/29.0.13846066"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
export TAURI_ANDROID_KEYSTORE_PATH="$HOME/kairos-release-keys/kairos-upload.keystore"
export TAURI_ANDROID_KEYSTORE_PASSWORD="$(sed -n 's/^storepass=//p' ~/kairos-release-keys/credentials.txt)"
export TAURI_ANDROID_KEY_ALIAS=kairos-upload
CI=true bunx tauri android build --aab --target aarch64
```

- Artifact: `src-tauri/gen/android/app/build/outputs/bundle/universalRelease/app-universal-release.aab`
  (versionName **1.0.0**, versionCode **1000000** — the Android release line is
  independent of the desktop app, which stays at 1.8.0. The version lives in
  `src-tauri/tauri.android.conf.json`; the next Android release must use a
  higher versionCode, e.g. `major*1_000_000 + minor*1_000 + patch`).
- Verify what you are uploading:
  `bundletool dump manifest --bundle <aab>` → package, versionCode,
  versionName, `USE_EXACT_ALARM` permission, **no INTERNET permission** in
  the release manifest.
- Play Console → **Internal testing** → create an internal testing track
  (email-list testers are fine for the smoke test) → upload the AAB →
  note the **versionCode** Play shows under App bundle explorer.
- [ ] **Play App Signing**: first upload enrolls the release key with Google —
      keep the upload key safe (step 0); Google holds and signs the
      production artifacts from here on.

## 3. Verify the installed build

- [ ] Opt a phone/emulator into the internal track or sideload the AAB's
      universal APK via bundletool:
      `java -jar bundletool.jar build-apks --bundle=app.aab --output=app.apks
      --ks="$HOME/kairos-release-keys/kairos-upload.keystore" --ks-key-alias=kairos-upload`
      then `install-apks --apks=app.apks`.
- [ ] Smoke checklist (release build, all must pass):
  - [ ] Emulator visual QA: launch the emulator with `-gpu host` (software
        SwiftShader rendering can show white WebView tile artifacts on the
        API 36 image that are not app defects).
  - [ ] Onboarding reaches the Timer screen on a phone layout.
  - [ ] Timer start/pause/finish records a session with correct focused time.
  - [ ] **Background + lock:** running session keeps counting (wall-clock
        deadline) and completes correctly on return.
  - [ ] **Deadline notification:** fires at the deadline with the screen off;
        tapping it opens the app on the Timer screen.
  - [ ] **Permission paths:** deny notifications at the pre-prompt — the
        timer still runs, records, and reconciles; enable later from
        Settings → Notifications.
  - [ ] **Process death:** force-stop during a session, reopen — session
        recorded exactly once at its original deadline.
  - [ ] Android Settings hides Hotkeys, Backup & Restore, Updates; Privacy &
        Data copy matches the hosted policy and links to it.
  - [ ] **Offline/no network:** airplane mode on — everything works; verify
        with `adb shell dumpsys netpolicy` or a packet-capture app that no
        outbound requests occur.
  - [ ] Clear All Data wipes with confirmation.

## 4. Store listing, content rating, declarations

Prepare the listing exactly from the committed metadata
(`metadata/android/en-US/` — title, short/full description, changelog,
privacy URL `https://shakibdshy.github.io/Kairos-Pomodoro/privacy`,
contact email) and assets (`metadata/android/images/`).

- [ ] **Main store listing:** paste title/short/full description; upload
      phone screenshots (2–8), feature graphic 1024×500, icon 512×512.
- [ ] **App content:**
  - Privacy policy URL: `https://shakibdshy.github.io/Kairos-Pomodoro/privacy`.
  - **Ads:** no. **In-app purchases:** none.
  - **Content rating (IARC):** answer the questionnaire (no user-generated
    content sharing, no gambling, etc.); expect _Everyone / 3+_.
  - **Target audience:** 13+; **not designed for children**; no appeal to
    children.
  - **Data Safety:** _No data collected, no data shared, all user data is
    stored on device only, data is encrypted in transit: N/A (no
    collection), deletion request: not applicable (local only)._ Every
    answer is "No" — the release build has no INTERNET permission, which is
    the proof.
  - **App access:** all features available without special access.
  - **Government apps / financial features / health / news / COVID-19 /
    weapons:** no to each.
  - **Exact alarms declaration:** timer use case — justification text in
    `docs/play-console-declarations.md`.
- [ ] **Countries/regions:** **select all, then exclude the EEA and UK
      member states** (spec decision: DSA non-trader).
- [ ] **Trader status:** declare **non-trader** (personal, no commercial
      activity) — consistent with excluding the EEA/UK.
- [ ] Record every answer in the ticket as you enter it; Play treats some as
      one-way doors.

## 5. Closed testing (12 testers, 14 consecutive days)

- [ ] Promote the tested build **Internal → Closed testing**: create a
      closed track (e.g. "kairos-closed"), upload or promote the same AAB.
- [ ] Add **12 tester emails** (Play requires 12 opted-in testers for
      personal accounts created after 13 Nov 2023 before production).
- [ ] Each tester: opt in via the join link, install from Play.
- [ ] **Run the 14-day clock:** Play counts consecutive days of a testing
      track being live with opted-in testers — keep the track live and do
      not let opt-ins lapse. Track daily:

| Day | Date | Track live | Testers opted in ≥12 | Notes |
| --- | ---- | ---------- | -------------------- | ----- |
| 1 … |      | ☐          | ☐                    |       |

- [ ] Set a reminder every 3 days (calendar) and a hard reminder on day 12.
- [ ] Watch the **Android vitals + pre-launch report** for the closed track;
      triage any crash (attach findings to the ticket).
- [ ] Respond to any Play policy email within the stated window.

## 6. Production application

- [ ] After 14 consecutive days pass: answer the production-access
      questionnaire (closed testing requirement satisfied).
- [ ] Promote the same AAB to **Production** with the countries from step 4.
- [ ] Final evidence package (attach to the ticket before submitting):
  - [ ] Guard scan: 0 critical findings (rerun
        `bash ~/repositories/app-store-compliance/agent-os/hooks/app-store-compliance-guard.sh .`
        after the last `git pull` of the playbook clone).
  - [ ] Metadata audit: clean on `metadata/android` (`--platform google`).
  - [ ] Privacy URL returns HTTP 200.
  - [ ] `.app-review-readiness.json` current (`checked_on` = release test
        date, every manual check honest).
  - [ ] Signed release AAB matches versionName 1.0.0 / versionCode 1000000 /
        package `com.kairos.pomodoro.app`.
- [ ] After submission: monitor the Play Console inbox daily for the first
      week; typical review time 1–7 days.
