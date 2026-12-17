# Data safety and timer correctness

Status: ready-for-agent
Scope: Pass 1 (data safety, timer correctness) and Pass 2 (tooling, docs)

## Problem Statement

A user of Kairos-Pomodoro trusts the app with the record of their focused work. The app currently breaks that trust in several independent ways:

- Restoring a backup can empty the entire database while reporting success. A file that looks plausible but contains no usable rows passes validation, the app deletes every existing record, restores nothing, and tells the user the restore worked.
- A restore that fails partway leaves the user with data that is partly deleted and partly restored, and the message only says the restore failed. There is no snapshot to fall back to.
- "Clear All Data" fires on a single click. There is no confirmation and no offer to export first.
- A migration that fails is still recorded as applied. The database silently drifts, and no later update will repair it.
- Finishing a session during overtime records far less focused time than actually elapsed. A user who leaves the app in the overtime state and walks away can lose most of that time, which contradicts the promise that a finish records the focused time.
- The opposite error happens during a break in the countdown: a session left running while the machine sleeps records the full planned duration as focused time, for minutes the user did not work.
- Skipping a phase writes a second record and abandons the first, so one skip becomes two records. The stray records are invisible in history but still count as started sessions, quietly lowering the daily score.
- Skipping a work phase at exactly the long-break cadence grants a second long break, so an abandoned session is rewarded like a completed one.
- Contributors cannot trust the tests for the riskiest SQL. Migrations and restore never run against a real database anywhere in the suite; the end-to-end layer substitutes a hand-written in-memory fake whose own comments admit it cannot read the application's seed statements.
- There is no linter or formatter, so conventions survive only by reviewer attention.
- The privacy documentation makes two claims that are not true: it promises an update-check toggle that does not exist, and it states that no data reaches any server while the app fetches a font from a third party on every launch.

## Solution

Make every destructive and time-recording path either safe or honest.

Restoring a backup validates the entire payload against the real schema before touching existing data, writes an automatic snapshot first, and never reports success when a row was skipped. Clearing all data and restoring both ask for confirmation, defaulting to exporting first. Migrations record a version only when every statement in that block succeeded, and detect and repair databases already stamped by a failed migration.

Elapsed time is derived from deadlines rather than from how many timer ticks happened, and time the machine was suspended is recognised and excluded, so focused time means the same thing across sleep, throttling, and a normal run. Each started session owns exactly one record that every exit path resolves, so skip, reset, and phase changes cannot duplicate or strand records. A long break requires a pomodoro to have been completed in that transition.

The data layer gains a single driver boundary so migrations and restore run against real SQLite in tests. Biome provides linting and formatting, and continuous integration compiles the Rust layer and audits dependencies, so a broken native build or a new advisory is caught before a release tag. The font is self-hosted, an update-check setting exists, and the privacy documents are corrected to match what the app does.

## User Stories

1. As a user restoring a backup, I want obviously invalid files rejected before anything is deleted, so that a mistaken file cannot cost me my history.
2. As a user restoring a backup, I want a file that parses but contains no usable data to be rejected, so that "valid JSON" is not enough to trigger a wipe.
3. As a user restoring a backup, I want rows with unknown or wrongly typed values rejected rather than silently dropped, so that I am never told a restore succeeded when part of it did not.
4. As a user restoring a backup, I want an automatic snapshot taken before any existing data is replaced, so that I can get back to where I was.
5. As a user restoring a backup, I want the snapshot location shown to me when a restore fails, so that I can recover without guessing.
6. As a user restoring a backup, I want a failure partway through to tell me plainly that my data is only partly restored, so that I do not keep using a database I believe is whole.
7. As a user restoring a backup, I want the confirmation dialog to name the snapshot that will be taken, so that I know what the safety net is before I jump.
8. As a user restoring a backup, I want the counts of what was restored, so that I can sanity-check it.
9. As a user restoring a backup, I want a file from a newer version refused with an explanation, so that I know to update the app instead of forcing it.
10. As a user restoring a backup, I want a backup with a recognised app identity but an unexpected schema version refused, so that incompatible data cannot corrupt my database.
11. As a user clearing all data, I want to confirm before anything is deleted, so that a stray click does not erase months of history.
12. As a user clearing all data, I want to be offered an export first, so that destroying my data is a reversible decision.
13. As a user clearing all data, I want the dialog to list what will be deleted, so that I am not guessing about scope.
14. As a user clearing all data, I want a partial failure reported honestly, so that I know some data may remain.
15. As a user updating the app, I want a migration that fails to stop the update cleanly and tell me, so that my database is not silently half-migrated.
16. As a user updating the app, I want a migration's version recorded only when it fully succeeded, so that the failed part is retried next time instead of being assumed done.
17. As a user updating the app, I want a database left by a previously failed migration to be detected and repaired, so that upgrading a second time fixes what the first attempt broke.
18. As a user who opens a database written by a newer build, I want a clear refusal rather than a silent no-op, so that I do not write data an older schema cannot represent.
19. As a user, I want migrations to be re-runnable without error, so that an interrupted startup does not leave the app unable to start.
20. As a user finishing a session during overtime, I want the overtime recorded accurately, so that the time I actually worked is the time that counts.
21. As a user leaving the app in overtime, I want the overtime to keep counting while the app is in the background, so that backgrounding is not a tax on my record.
22. As a user whose machine sleeps during a countdown, I want the slept time excluded from focused time, so that a closed lid does not manufacture focus minutes.
23. As a user whose machine sleeps during overtime, I want the slept time excluded the same way, so that both phases treat suspension identically rather than erring in opposite directions.
24. As a user, I want a session that runs across sleep to record the same focused time regardless of which phase it was in, so that the rule is predictable.
25. As a user, I want pausing to keep excluding time exactly as it does today, so that the existing pause behaviour is not regressed by the change.
26. As a user, I want overtime to keep counting as focused time, so that the documented meaning of overtime does not change.
27. As a user, I want a finished session's recorded duration to remain the single definition the app already publishes, so that no exit path invents its own arithmetic.
28. As a user, I want the finish summary and the stored record to agree, so that what I see is what was saved.
29. As a user skipping a work phase, I want exactly one session recorded for it, so that my history reflects what happened.
30. As a user skipping a work phase before it completes, I want it counted as started but not completed, so that my completion rate is honest.
31. As a user skipping a work phase after it completes, I want it counted as completed, so that a skip after the countdown is not penalised.
32. As a user resetting or changing phase mid-session, I want the live session resolved, so that no record is stranded.
33. As a user returning after the app was killed mid-session, I want the app to reconcile the stranded record, so that a crash does not leave a phantom session.
34. As a user, I want my daily score's started count to reflect sessions I actually started, so that duplicate records do not quietly lower my score.
35. As a user, I want a long break to require a completed pomodoro, so that abandoning a session cannot earn a second rest.
36. As a user, I want skipping a break to move to the next phase without creating a work record, so that the lifecycle stays coherent.
37. As a user, I want the new suspended-time and skip vocabulary to be reflected in the glossary, so that the app's language and behaviour agree.
38. As a user, I want the app to work fully offline, so that typography does not depend on a third party being reachable.
39. As a user, I want the update check to be switchable off, so that the privacy document's promise is true.
40. As a user, I want the privacy document to describe exactly what the app does, so that I can decide whether to trust it.
41. As a developer, I want migrations and restore tested against a real SQLite database, so that SQL errors are caught before a release.
42. As a developer, I want a single driver boundary rather than per-test database fakes, so that tests exercise the same SQL production runs.
43. As a developer, I want the tests to assert observable outcomes rather than emitted SQL strings, so that refactors do not break tests that were never checking behaviour.
44. As a developer, I want linting and formatting enforced, so that conventions do not rely on reviewer memory.
45. As a developer, I want the Rust layer compiled in continuous integration, so that a native build error is not discovered only when cutting a release.
46. As a developer, I want dependency advisories checked in continuous integration, so that a new advisory is caught within a day rather than at the next audit.
47. As a developer, I want the timer worker testable without a real worker, so that timing behaviour can be driven by a controlled clock.
48. As a developer, I want a failing test written before each fix, so that the bug is demonstrated rather than assumed.
49. As a maintainer, I want the driver-seam decision recorded, so that a future reader does not remove the seam as useless indirection.
50. As a maintainer, I want the reformat recorded in a blame-ignore file, so that one housekeeping commit does not obscure the history.

## Implementation Decisions

### One new seam: the database driver boundary

The data layer depends on a narrow driver contract — execute a statement, select rows, return a last-insert identifier — and nothing else. Two adapters satisfy it: the production adapter wrapping the Tauri SQL plugin, and a test adapter backed by real SQLite. Existing guarantees stay where they are: one shared connection, serialized writes, and a busy timeout. This is the only new seam in the change, and ADR 0001 records why it exists.

### Restore becomes a pipeline with a gate

Read, parse, deep-validate, snapshot, wipe, insert. Deep validation is a pure function over the parsed payload returning either an accepted payload or a structured list of problems. It completes before the snapshot and long before the wipe. Validation rules:

- The application identity must match; otherwise refuse.
- A format or schema version newer than supported is refused with an explanation.
- The data member must be an object whose keys are all known tables. An unknown table name is refused rather than dropped, because dropping it is data loss.
- Every present table must be an array.
- Every row must be an object. A row containing a key outside that table's allowed columns is refused.
- Every value must match its column's type: integers must be finite and within a defined bound, text must be text, and null is allowed only where the schema permits it.
- Any violation refuses the whole file. Nothing is written, and the response names what was wrong.

The snapshot is a full export written to a dedicated application data location with a timestamped name before the wipe begins. Any failure returns the snapshot location. A restore never reports success if any row was not inserted; the count of what was and was not restored is reported.

The no-transaction posture is retained, not reversed. The plugin's shared connection cannot be trusted with explicit transaction control, which is already documented in the data layer; the snapshot is the mitigation for the remaining window, not a substitute it makes unnecessary.

### Destructive actions confirm

Clearing all data and restoring both go through a confirmation dialog that inventories what is affected and defaults to exporting first. Clearing remains non-atomic by design but must report partial failure honestly; it already attempts every table.

### Migrations record success, not attempts

A migration block's version is written only after every statement in that block succeeds. A failure halts the migration, surfaces a real error, and does not advance the version. On startup, before trusting the recorded version, the app verifies that the columns each migration was supposed to add actually exist and re-runs the missing ones — that is the repair path for databases already stamped by a failed attempt. A database whose recorded version exceeds the build's target version is refused with an explanation.

### Elapsed time comes from deadlines

The timer worker derives both the remaining countdown and the overtime from a deadline rather than from an incrementing counter, so tick coalescing and background throttling cannot change the recorded number. The worker also reports the elapsed real time since its previous tick; a gap beyond a defined threshold is classified as suspended time and excluded. The published definition of a session's duration is preserved unchanged: planned duration minus remaining plus overtime, with suspended time excluded. Pause behaviour is unchanged.

### One record per session

Starting a session opens exactly one record. Every exit path — finish, skip, abandon, reset, phase change — resolves that same record rather than creating a second one. Skip records the focused time and marks the session as started but not completed, or as completed when the countdown had already run out. A startup sweep resolves records left behind by an unclean exit so that the started count stays honest.

### Long breaks require completion

The phase transition carries an explicit signal that a pomodoro was completed in this transition. A long break requires that signal; the cadence modulo alone is no longer sufficient. Expressing cadence as pomodoros-since-last-long-break is a deliberate follow-up, not part of this change.

### Tooling and documentation

Biome provides linting and formatting, adopted as one baseline commit recorded in a blame-ignore file. Continuous integration gains a Rust compile check, a dependency audit, and a lint step. In-range dependency vulnerabilities are fixed; major upgrades remain deferred. Inter is vendored and served from the bundle, its licence shipped alongside, and the font host removed from the content security policy. A persisted update-check setting drives the automatic check and is exposed in settings. The privacy document and the in-app privacy copy are corrected to describe the actual behaviour.

## Testing Decisions

A good test here drives a public entry point and asserts an observable outcome: a returned result, the rows in a real database, the messages a worker emits for a controlled clock, or the state a store settles into. Tests must not assert emitted SQL strings or call sequences; the existing database test that does exactly that is to be replaced, not extended.

The one new seam is the database driver. Every other area uses a seam that already exists: the exported worker script can be evaluated against a sandboxed global, store actions can be driven directly, and the recorded-time helpers are pure. Prior art for each already exists in the unit suite.

Coverage to add or extend:

- Migration behaviour against real SQLite: a failing statement leaves the version unadvanced; a re-run is idempotent; a database stamped by a failed attempt is repaired; a newer-versioned database is refused.
- Restore against the real schema: a table of hostile and malformed payloads each refused with zero writes; a valid round-trip restoring exact rows and counts; foreign-key ordering respected during wipe and insert; a mid-insert failure reporting the snapshot location.
- Restore validation as a pure function, table-driven over unknown tables, non-array tables, unknown row keys, wrong types, non-finite numbers, negative durations, and prototype-polluting keys.
- The timer worker driven by a controlled clock: normal ticks, coalesced ticks, absent ticks during a gap, and a gap that begins during overtime. Each asserts the same focused time for equivalent real time.
- The session store: skip, reset, and phase change each leave exactly one record per started session; a skip before completion yields started-but-not-completed; a skip after completion yields completed.
- The phase helper: a skip at exactly the long-break cadence does not grant a long break.

The end-to-end fake database remains for interface flows, but it stops being the only database coverage, and no SQL correctness claim rests on it.

## Out of Scope

- Merge-style restore. Restore keeps replace semantics; merge is a separate feature.
- Type-to-confirm ceremony on destructive actions.
- Expressing long-break cadence as pomodoros-since-last-long-break.
- An accessibility pass.
- Tightening the SQL plugin's capability scope, and hardening the content security policy with explicit object, base, and frame restrictions.
- Major dependency upgrades.
- Splitting the large production chunk.
- Removing the duplicate lockfile and other repository housekeeping.

## Further Notes

- The glossary gained two terms for this work: suspended time, and skip as a third session-lifecycle outcome alongside finish and abandon. The spec uses that vocabulary deliberately; skip is not a synonym for abandon, because an abandoned session is discarded while a skipped one is recorded as started.
- The ordering is a dependency, not a preference: the driver seam lands first, because the restore and migration tests in Pass 1 are the reason it exists. After that, restore, then the destructive-action confirmation, then migrations, then elapsed time, then the session record lifecycle.
- Detecting a partially applied migration is inherently heuristic; verifying that each migration's columns exist is the chosen test, and it is the reason migrations must remain idempotent.
- The plugin's inability to support explicit transactions is a constraint, not a defect to fix here. If it is ever revisited, it supersedes the snapshot reasoning and should update ADR 0001's neighbour rather than silently changing the restore design.
- The issue tracker is not configured in this repository, so this spec lives in the repository rather than as a tracked issue. Publishing should become possible after the project's skill setup is run.
