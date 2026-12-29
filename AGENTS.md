# SGEN — development guidelines

How to work in this repository. Read this before writing code.

**This file is the standard.** It describes the code we want, not a census
of the code we happen to have. Where existing code deviates from these
rules, the rules win — fix it or flag it, never imitate it. Copying a
sloppy pattern because "it already looks like that" is how sloppiness
spreads.

## What this is

SGEN is a training statistics application that syncs an athlete's
Intervals.icu and Garmin data into a local mirror and serves analytics on
top:

| Module | Stack | Purpose |
| --- | --- | --- |
| `backend/` | Java, Spring Boot, Maven, JPA + MySQL | HTTP API (`/api/…`) on :8081, Intervals/Garmin sync, mirror tables, fitness computations |
| `frontend/` | React 18 + Vite + Tailwind | Web UI, built into `backend/src/main/resources/static/`; ships as an Android app via Capacitor (`frontend/android/`, built with `VITE_API_URL`) |

`openapi-spec.json` documents the API; `GarminAPI/` holds Garmin service
integration code.

## Design principles

**Decompose until each unit is obvious.** This is the single most
important rule in this file. Classes and methods must not be large
monoliths: a class does one job, a method does one thing and is short
enough to read at a glance. When a method grows a second job, extract a
private helper named after what it returns or does. When a class grows a
second responsibility, split it — that is the established shape of the
Intervals services (`IntervalsActivityFeedService`,
`IntervalsActivityDetailService`, `IntervalsActivityOpsService`,
`IntervalsStatsService`, `IntervalsImageService`, `IntervalsMirrorService`,
`IntervalsApiClient` all exist because `IntervalsService` was kept as a
thin orchestrator). A file that accumulates unrelated methods is already
too big; break it down before adding more to it. Develop it right the
first time: a change that lands as one more method in an already-loaded
class is not finished.

**Name the contract, not the mechanics.** A reader should know what a call
yields without opening it (`fetchMirroredDoc`, `topUpMirror`,
`recordIntervalsLoadForDate`). Avoid `helper`, `util2`, `doStuff` names.

**Prefer early returns over nesting.** Guard conditions at the top; keep
the happy path at the left margin. Collapse duplicate branches into one
instead of leaving near-identical `else` arms.

**Comments explain *why*, never *what*.** State the reason or the
invariant ("upserts are change-detected so an identical payload skips the
write", "children must be deleted before the parent rows"). Do not restate
the code in prose.

**Reuse before writing.** Check the existing services and frontend
`utils/` before adding new ones. Match the surrounding conventions only
where they meet this file's bar; where they don't, write the better
version instead.

**Duplicated logic is not allowed.** The same rule, query or flow may never
live in two places — extract it into one shared method and call it from
both. `garmin_` id routing exists precisely so each special case is handled
in one place; do not add a second copy of a rule somewhere else.

**Efficient, but boring.** Clear O(n) over clever micro-optimizations.
Batch where batching is natural (the mirror's change-detected upserts and
incremental daily-load bookkeeping exist for this reason — keep them
incremental). Avoid excessive try/catch; put error boundaries where errors
actually surface.

**Data flows one way.** Controller → service → repository; controllers
stay thin and `IntervalsService` stays an orchestrator. On the frontend,
shared state lives in one place and components consume it — never the same
fetch logic in two components.

## Quality bar — non-negotiables

- **Types are real.** No `any`, unchecked casts or silent type-escapes.
  If a boundary genuinely is untyped (Intervals/Garmin JSON in), validate
  it there and give the rest of the code a proper type.
- **No magic values.** Numbers, strings and timeouts with meaning get a
  named constant (the >= 76% FTP work threshold is a named constant for
  this reason).
- **No dead code.** No commented-out blocks, unused params/exports/imports,
  unreachable branches, or files kept "just in case". Delete; git
  remembers. (`@Async` here is an example of dead code to remove, not to
  copy.)
- **No silent failures.** Errors are either handled meaningfully at the
  right boundary or propagated with context. An empty `catch` or a
  swallowed failure that hides a bug is a defect, not robustness.
- **Immutability by default.** Prefer `final`, `readonly`, value objects
  and pure functions; isolate mutation to the smallest scope. Domain logic
  stays pure — side effects live at the edges (network, DB).
- **Correctness before cleverness.** Straightforward code that is
  obviously right beats compact code that must be proven right.
- **Public surfaces stay small.** Export only what callers need; keep
  internals private. A method that exists "for later" is deleted now.
- **Security is the default.** Auth and authorization are checked at the
  boundary on every request; user input is validated before use; secrets
  (JWT_SECRET, DB credentials, API keys) live in env/`.env` and never in
  code, logs or commits.
- **Every change keeps its promises.** If you touch code that violates
  this file, leave it better than you found it — fix the violation rather
  than copy it. "It was already like that" is not an excuse.

## Testing expectations

- Backend tests run with `mvn test` (JUnit 5 + Mockito), frontend tests with
  `node --test src/utils/*.test.js src/utils/nutrition/*.test.js`. Pure logic
  (`utils/`, mirror behavior, selection/zone/nutrition math) is covered — keep it
  that way when changing it. **Reproduce, then fix:** when fixing a bug,
  write a failing test that shows it first when the infrastructure can
  express it.
- Mirror/backfill behavior is stateful and easy to regress — new logic
  there is expected to come with a test.
- Keep tests aligned with real API shapes — the Intervals mirror only
  serves what upstream actually returns.

## Deploy / git workflow

- **The working directory is overwritten from git on every deploy.** Uncommitted
  changes are lost when `deploy-to-server.sh` / `rebuild-and-start.sh` runs.
- Therefore: **always `git commit` and `git push` after making changes**, or they
  will never reach the running service.
- Commit style: short imperative message, **no** "Generated with …" trailer and
  **no** `Co-Authored-By` lines.
- **All code, comments, docs and UI strings must be in English** — no Swedish
  anywhere in the repo. (Replies to the user may be in Swedish.)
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
