# Play Console declarations (Kairos-Pomodoro 1.8.0, Android)

The record of what the Play Console forms must say, kept next to the code that
makes each answer true. The owner transcribes these during submission (#69/#70).

## Permissions

| Permission                     | Why the app declares it                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `USE_EXACT_ALARM`              | Arms the phase-deadline alarm (see below). Auto-granted; declared, not requested.                                        |
| `POST_NOTIFICATIONS`           | Shows the phase-deadline notification. Requested in-context from the app (#65).                                          |
| `RECEIVE_BOOT_COMPLETED`       | Re-arms pending deadline alarms after a reboot (added by the notification plugin).                                       |
| `WAKE_LOCK`                    | Lets the alarm fire while the device is asleep (added by the notification plugin).                                       |
| `INTERNET` (debug builds only) | Dev-server live reload. The release manifest has no INTERNET permission: the app makes zero network requests on Android. |

### Exact alarm justification (`USE_EXACT_ALARM`)

> Kairos-Pomodoro is a focus timer. Its core function is alerting the user when
> a timed session or break reaches its deadline. The user may lock the screen,
> switch apps, or Android may kill the backgrounded process while a session
> runs; Android freezes background app timers, so an in-process countdown
> cannot deliver the alert. The app arms one exact alarm (`AlarmManager.setExactAndAllowWhileIdle`)
> for the current phase deadline through the standard notification plugin and
> cancels or re-arms it on every timer transition (pause, resume, time
> adjustment, skip, reset, finish, abandon, phase change). When exact
> scheduling is unavailable, the app falls back to allow-while-idle scheduling
> and reconciles the finished session against its deadline the next time the
> app opens, so correctness never depends on the permission. The alarm is used
> only to notify at a user-configured deadline; the app has no server, no
> messaging, and no background work beyond this single alert.

## Data Safety

- **Data collected: none. Data shared: none.**
- All data (tasks, sessions, categories, settings, journal, badges) is stored
  in local SQLite on the device and never leaves it.
- No accounts, no analytics, no tracking, no ads, no in-app purchases.
- No network requests at all on Android (no update check — desktop-only;
  fonts are bundled).

## App content

- **App access:** all features are available without login or credentials.
- **Ads:** no ads. **In-app purchases:** none. **Financial features:** none.
- **Target audience:** 13+; not designed for children; no appeal to children.
- **Category:** Productivity.
- **Content rating questionnaire:** no user-generated content sharing, no
  violence/gambling/etc.; expected rating "Everyone"/IARC 3+.
- **Government apps:** no. **Financial features:** no. **Health:** no.
- **News:** no. **COVID-19:** no. **Weapon-related:** no.
- **Trader status:** personal, non-trader account (no commercial purchases in app).
- **Countries:** all countries **excluding the EEA and UK** (DSA non-trader
  constraint), per the approved spec.
- **Exact alarms declaration:** timer use case, justification above.
- **Developer verification / package registration:** owner completes identity
  verification in Play Console; package `com.kairos.pomodoro.app` is registered
  to this account.
