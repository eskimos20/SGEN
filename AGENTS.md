# SGEN — agent notes

## Deploy / git workflow

- **The working directory is overwritten from git on every deploy.** Uncommitted
  changes are lost when `deploy-to-server.sh` / `rebuild-and-start.sh` runs.
- Therefore: **always `git commit` and `git push` after making changes**, or they
  will never reach the running service.
- Commit style: short imperative message, **no** "Generated with …" trailer and
  **no** `Co-Authored-By` lines.
- **All code, comments, docs and UI strings must be in English** — no Swedish
  anywhere in the repo.
- Active branch: `main` (remote: github.com/eskimos20/SGEN).
- Versioning: `backend/pom.xml` is the source of truth. Whenever it changes, set the
  same version in `frontend/package.json`, `frontend/package-lock.json` (top two
  entries) and `frontend/android/app/build.gradle` (`versionName`, plus
  `versionCode` = major*10000 + minor*100 + patch, e.g. 5.3.0 -> 50300).
  The version must never go down: Android refuses to install an APK whose
  `versionCode` is lower than the installed one ("package appears invalid").

## Build / run

- Backend: `cd backend && mvn compile` (Spring Boot, serves on :8081).
- Full rebuild + service restart: `./rebuild-and-start.sh`
  (builds frontend into `backend/src/main/resources/static`, then the jar).
- Runtime logs: `journalctl -u sgen.service` (runs on this host, ESKIMOS-SERVER).

## Architecture notes (Garmin flow)

- `IntervalsService` is a thin orchestrator. Domain work lives in:
  `IntervalsActivityFeedService` (activity list + hydration),
  `IntervalsActivityDetailService` (single-activity view),
  `IntervalsActivityOpsService` (update/delete/upload/interval ops),
  `IntervalsStatsService` (curves, training totals, preferences),
  `IntervalsImageService` (map/chart PNGs), `IntervalsMirrorService`
  (mirror persistence), `IntervalsApiClient` (all rate-limited GETs).
- With an active Garmin connection, `IntervalsService.fetchAllData` serves
  activities/events **only** from the local mirror tables
  (`intervals_activity`, `intervals_event`) — `SOURCE=DB` in logs.
  **No Intervals activity-data GETs ever run for Garmin-connected users.**
  The only exception is the one-time bootstrap import when the mirror is
  empty — gated by the `activities-seeded` doc in `intervals_documents` so
  it never re-triggers. There are NO lazy "heal" fetches: missing
  streams/intervals/details/map stay missing until the backfill importer
  populates them. Wellness, training totals, power/HR/pace curves,
  compute-intervals and best-efforts are all mirror/local-Garmin only.
  Activity details for mirror-missed ids return `{incomplete: true}`.
- Allowed Intervals reads for Garmin users: athlete profile +
  sport-settings (served mirror-first from `intervals_athlete`, refreshed
  ~24h via `fetchMirroredDoc`/`GarminSportSettingsService`), single-event
  fetch/update fallback, and all writes (activity upload/update/delete,
  gear, intervals, events, wellness).
- Never persist PUT/POST response echoes to `intervals_athlete` — they are
  slimmer docs (no sportSettings/custom_items). Always refetch the
  canonical GET doc after a write, as `updateAthleteProfile` and
  `updateAthleteSportSettings` do.
- `garmin_`-prefixed ids are routed locally everywhere: detail view,
  update, delete (children first + daily-load row + upstream copy via
  `garmin_activities.intervals_activity_id`), interval writes
  (`garmin_activity_intervals`), compute-intervals (stored streams), gear
  (PUT to the linked Intervals copy).
- `GarminWorkoutService`/`GarminPushProcessor` run background work on
  dedicated executors — `@Async` is dead code (no `@EnableAsync`); do not
  rely on it.
- `garmin_activities.intervals_activity_id` links a Garmin activity to its
  uploaded Intervals copy — set by `GarminFileService` after FIT upload and
  lazily by `pushToIntervalsCopy`/gear update via the time-match heuristic.
- `IntervalsMirrorService.topUpMirror` is the single incremental mirror
  refresh (activities + events + wellness), throttled to one run per 10 min
  per user; every read path calls it before serving. Upserts are
  change-detected — an identical merged payload skips the write AND the
  daily-load recompute. Locally created events keep negative ids; upstream
  copies merge into the local row via `sgen_intervals_id` (never a second
  row) and are protected from `pruneEvents`.
- Daily-load bookkeeping is incremental: mirror writes call
  `recordIntervalsLoadForDate` for their day, every `garmin_activities`
  mutation calls `rebuildGarminLoads`, and `recordIntervalsLoads`
  (fetch/backfill) only writes changed days and flags a debounced EMA
  recompute — `recompute` preloads the series in one query and skips
  unchanged rows.
- `IntervalsBackfillService` runs on a dedicated single-thread executor —
  `@Async` does NOT work here (self-invocation + no @EnableAsync). The
  HTTP endpoint must return immediately; never run the import inline.
  `clearStatus` cancels a running job via the generation counter.
- The mirror is populated by `IntervalsBackfillService` (import via
  `/api/statistics/backfill-loads`), which also writes `user_daily_load`
  rows with `source='INTERVALS'` and recomputes `user_fitness` (CTL/ATL).
- `GET /api/statistics/backfill-loads/status` derives `importedActivities`
  from `sumActivityCount(userId, 'INTERVALS')` — it is DB-derived, not in-memory.
- `GarminDataCleanupService.deleteAllGarminData` must wipe Garmin tables,
  the mirror tables, all `user_daily_load`, and `user_fitness` —
  otherwise old import counts and CTL/ATL survive a disconnect.
- `garmin_activity_streams`/`garmin_activity_intervals` are keyed by
  `garmin_activities.id` — delete children before the parent rows.

## Intervals.icu interval writes

- `PUT /api/v1/activity/{id}/intervals` turns every submitted interval into
  WORK — a RECOVERY `type` is ignored. Send only work ranges; Intervals fills
  all uncovered time (including warm-up/cool-down) with RECOVERY rows.
  `end_index` is exclusive. Adjacent uncovered time always merges into ONE
  RECOVERY row, so back-to-back recovery steps are sent as WORK intervals
  labeled `Recovery`; SGEN reads them back as RECOVERY via `intervalType`
  (frontend) / `IntervalEnrichment.type` (backend).
- Find Intervals → "Use Intervals from Workout" (`frontend/src/utils/plannedIntervals.js`)
  takes only step timing from the paired calendar workout (work = >= 76% FTP,
  same threshold as Workout Mode); recorded power/HR are never changed. When
  the workout has `until_lap_press`, the first such step is treated as
  flexible: power (fallback HR) is used only to estimate the whole-workout
  shift that best separates planned work from recovery.
