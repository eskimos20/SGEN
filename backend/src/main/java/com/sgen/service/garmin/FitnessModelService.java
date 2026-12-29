package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.sgen.entity.*;
import com.sgen.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

/**
 * Own fitness model: aggregates daily training load per source
 * (GARMIN / INTERVALS) into user_daily_load, then recomputes the
 * CTL/ATL/TSB exponential series into user_fitness.
 * CTL: EMA tau 42d, ATL: tau 7d, TSB = CTL-ATL, rampRate = CTL delta /7d.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class FitnessModelService {

    private static final int LOOKBACK_DAYS = 400;
    private final UserDailyLoadRepository dailyLoadRepository;
    private final UserFitnessRepository fitnessRepository;
    private final GarminActivityRepository garminActivityRepository;
    private final GarminMergeService garminMergeService;
    private final UserRepository userRepository;
    private final com.sgen.service.UserLookupService userLookupService;
    private final IntervalsActivityRepository intervalsActivityRepository;
    private final com.sgen.repository.IntervalsWellnessRepository wellnessRepository;
    private final GarminClientFactory garminClientFactory;
    private final com.fasterxml.jackson.databind.ObjectMapper objectMapper;

    /**
     * Debounced EMA recompute: daily-load writes flag the user here and a
     * single background thread recomputes each dirty user at most once per
     * interval — bulk imports (hundreds of activities) never pay a
     * 400-day recompute per row.
     */
    private final java.util.Set<Long> pendingRecompute = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private final java.util.concurrent.ScheduledExecutorService recomputeScheduler =
            java.util.concurrent.Executors.newSingleThreadScheduledExecutor(r -> {
                Thread t = new Thread(r, "fitness-recompute");
                t.setDaemon(true);
                return t;
            });

    @jakarta.annotation.PostConstruct
    void startRecomputeFlusher() {
        recomputeScheduler.scheduleWithFixedDelay(
                this::flushPendingRecomputes, 15, 15, java.util.concurrent.TimeUnit.SECONDS);
    }

    private void flushPendingRecomputes() {
        for (Long uid : pendingRecompute) {
            if (!pendingRecompute.remove(uid)) continue;
            try {
                recompute(uid);
            } catch (Exception e) {
                log.debug("Recompute failed for user {}: {}", uid, e.getMessage());
            }
        }
    }

    /** Flag a user's fitness series for recompute within ~15s. */
    public void markForRecompute(Long userId) {
        if (userId != null) pendingRecompute.add(userId);
    }

    /**
     * Rebuild GARMIN-sourced daily loads from stored garmin_activities.
     * Local Garmin data is authoritative — counts every stored activity;
     * Intervals copies are filtered at record-time in recordIntervalsLoads.
     */
    @Transactional
    public void rebuildGarminLoads(Long userId) {
        List<GarminActivity> acts = garminActivityRepository
                .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(
                        userId, java.time.LocalDateTime.of(2000, 1, 1, 0, 0), java.time.LocalDateTime.now().plusDays(1));
        Map<LocalDate, double[]> byDay = new HashMap<>();
        for (GarminActivity a : acts) {
            if (Boolean.TRUE.equals(a.getManual())) continue; // MoveIQ items are not real sessions
            LocalDate d = a.getStartDateLocal() != null ? a.getStartDateLocal().toLocalDate() : null;
            if (d == null || a.getTrainingLoad() == null) continue;
            double[] acc = byDay.computeIfAbsent(d, k -> new double[2]);
            acc[0] += a.getTrainingLoad();
            acc[1]++;
        }
        var changed = new java.util.concurrent.atomic.AtomicBoolean(false);
        byDay.forEach((d, acc) -> {
            UserDailyLoad row = dailyLoadRepository
                    .findByUserIdAndLoadDateAndSource(userId, d, "GARMIN")
                    .orElseGet(() -> UserDailyLoad.builder().userId(userId).loadDate(d).source("GARMIN").build());
            if (row.getTrainingLoad() == null || Math.abs(row.getTrainingLoad() - acc[0]) > 0.001
                    || row.getActivityCount() == null || row.getActivityCount() != (int) acc[1]) {
                row.setTrainingLoad(acc[0]);
                row.setActivityCount((int) acc[1]);
                dailyLoadRepository.save(row);
                changed.set(true);
            }
        });
        if (changed.get()) recompute(userId);
    }

    /** Backwards-compatible overload — Intervals feed param no longer used (GARMIN wins). */
    @Transactional
    public void rebuildGarminLoads(Long userId, JsonNode ignored) {
        rebuildGarminLoads(userId);
    }

    /** Record INTERVALS-sourced loads seen during a fetchAllData call (cache + merge input). */
    @Transactional
    public void recordIntervalsLoads(Long userId, JsonNode activities) {
        recordIntervalsLoads(userId, activities, true);
    }

    /**
     * Same but optionally flags a debounced EMA recompute (backfill loops
     * pass false and recompute once at the end). Dedup candidates are
     * scoped to the activity window, and the series is only flagged when
     * a day's load actually changed.
     */
    @Transactional
    public void recordIntervalsLoads(Long userId, JsonNode activities, boolean recompute) {
        if (activities == null || !activities.isArray()) return;
        LocalDate minD = null, maxD = null;
        for (JsonNode a : activities) {
            String ds = a.path("start_date_local").asText("");
            if (ds.length() < 10) continue;
            try {
                LocalDate d = LocalDate.parse(ds.substring(0, 10));
                if (minD == null || d.isBefore(minD)) minD = d;
                if (maxD == null || d.isAfter(maxD)) maxD = d;
            } catch (Exception e) {
                log.debug("Unparsable activity date '{}', skipping: {}", ds, e.getMessage());
            }
        }
        List<GarminActivity> localGarmin = minD != null
                ? localRealActivities(userId,
                        minD.minusDays(1).atStartOfDay(), maxD.plusDays(2).atStartOfDay())
                : List.of();
        int skippedDup = 0;
        Map<LocalDate, double[]> byDay = new HashMap<>();
        for (JsonNode a : activities) {
            double load = a.path("icu_training_load").asDouble(0);
            String ds = a.path("start_date_local").asText("");
            if (load <= 0 || ds.length() < 10) continue;
            if (!localGarmin.isEmpty() && garminMergeService.isDuplicateOfLocal(localGarmin, a)) { skippedDup++; continue; }
            LocalDate d;
            try { d = LocalDate.parse(ds.substring(0, 10)); } catch (Exception e) { continue; }
            double[] acc = byDay.computeIfAbsent(d, k -> new double[2]);
            acc[0] += load;
            acc[1]++;
        }
        var changed = new java.util.concurrent.atomic.AtomicBoolean(false);
        byDay.forEach((d, acc) -> {
            UserDailyLoad row = dailyLoadRepository
                    .findByUserIdAndLoadDateAndSource(userId, d, "INTERVALS")
                    .orElseGet(() -> UserDailyLoad.builder().userId(userId).loadDate(d).source("INTERVALS").build());
            if (row.getTrainingLoad() == null || Math.abs(row.getTrainingLoad() - acc[0]) > 0.001
                    || row.getActivityCount() == null || row.getActivityCount() != (int) acc[1]) {
                row.setTrainingLoad(acc[0]);
                row.setActivityCount((int) acc[1]);
                dailyLoadRepository.save(row);
                changed.set(true);
            }
        });
        if (recompute && changed.get()) markForRecompute(userId);
    }

    /**
     * Recompute one day's INTERVALS-sourced daily load from all mirror
     * activities on that date. Called whenever an activity is written to
     * the mirror — every ingest path (stats fetch, backfill, event sync,
     * details view) keeps daily loads current without depending on which
     * date window the user happens to view. Intervals copies of locally
     * stored Garmin activities are excluded (GARMIN wins). The user is
     * flagged for a debounced EMA recompute — the series updates within
     * ~15s regardless of which page the user views.
     */
    @Transactional
    public void recordIntervalsLoadForDate(Long userId, java.time.LocalDate date) {
        try {
            // Dedup candidates can only match the surrounding days — the
            // isDuplicateOfLocal heuristic compares start times and durations.
            List<GarminActivity> localGarmin = localRealActivities(userId,
                    date.minusDays(1).atStartOfDay(), date.plusDays(2).atStartOfDay());
            double sum = 0;
            int count = 0;
            for (var row : intervalsActivityRepository
                    .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalDesc(
                            userId, date.atStartOfDay(), date.plusDays(1).atStartOfDay())) {
                try {
                    JsonNode a = objectMapper.readTree(row.getPayloadJson());
                    double load = a.path("icu_training_load").asDouble(0);
                    if (load <= 0) continue;
                    if (!localGarmin.isEmpty() && garminMergeService.isDuplicateOfLocal(localGarmin, a)) continue;
                    sum += load;
                    count++;
                } catch (Exception e) {
                    log.debug("Mirror payload parse for daily load: {}", e.getMessage());
                }
            }
            UserDailyLoad row = dailyLoadRepository
                    .findByUserIdAndLoadDateAndSource(userId, date, "INTERVALS").orElse(null);
            if (count == 0) {
                if (row != null) {
                    dailyLoadRepository.delete(row);
                    pendingRecompute.add(userId);
                }
                return;
            }
            if (row == null) {
                row = UserDailyLoad.builder().userId(userId).loadDate(date).source("INTERVALS").build();
            }
            row.setTrainingLoad(sum);
            row.setActivityCount(count);
            dailyLoadRepository.save(row);
            pendingRecompute.add(userId);
        } catch (Exception e) {
            log.debug("Daily-load recompute for {} on {} failed: {}", userId, date, e.getMessage());
        }
    }

    /**
     * Seed the EMA from Intervals' last known ctl/atl so the local series
     * continues seamlessly instead of starting at zero. Reads only the
     * newest handful of mirrored wellness rows — the seed always copies
     * the latest value, so there is no reason to parse the full range.
     * Writes a seed row only when nothing exists before that date.
     */
    @Transactional
    public void seedFitnessBaselineIfNeeded(Long userId) {
        JsonNode latest = null;
        for (var w : wellnessRepository.findTop30ByUserIdOrderByWellnessDateDesc(userId)) {
            try {
                var p = objectMapper.readTree(w.getPayloadJson());
                if (p.path("ctl").asDouble(0) > 0) { latest = p; break; }
            } catch (Exception e) {
                log.debug("Wellness payload parse failed, skipping row: {}", e.getMessage());
            }
        }
        if (latest == null) return;
        LocalDate seedDate;
        try { seedDate = LocalDate.parse(latest.path("id").asText("").substring(0, 10)); }
        catch (Exception e) { return; }
        boolean exists = fitnessRepository
                .findTopByUserIdAndFitnessDateBeforeOrderByFitnessDateDesc(userId, seedDate.plusDays(1))
                .isPresent();
        if (exists) return; // series already seeded/continues — don't clobber
        UserFitness row = UserFitness.builder()
                .userId(userId).fitnessDate(seedDate)
                .dailyLoad(0.0)
                .ctl(latest.path("ctl").asDouble(0))
                .atl(latest.path("atl").asDouble(0))
                .tsb(latest.path("ctl").asDouble(0) - latest.path("atl").asDouble(0))
                .build();
        fitnessRepository.save(row);
    }

    /**
     * Locally stored Garmin activities excluding MoveIQ auto-detections
     * (manual=1). MoveIQ events often duplicate a recorded session and are
     * not counted as activities by Garmin Connect or Intervals.icu.
     */
    private List<GarminActivity> localRealActivities(Long userId) {
        return localRealActivities(userId,
                java.time.LocalDateTime.of(2000, 1, 1, 0, 0),
                java.time.LocalDateTime.now().plusDays(1));
    }

    /** Same, scoped to a date window — dedup candidates can only match
     *  sessions close in time, so callers should pass the narrowest
     *  range covering their activities instead of scanning the table. */
    private List<GarminActivity> localRealActivities(Long userId,
            java.time.LocalDateTime from, java.time.LocalDateTime to) {
        return garminActivityRepository
                .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(userId, from, to)
                .stream()
                .filter(a -> !Boolean.TRUE.equals(a.getManual()))
                .collect(java.util.stream.Collectors.toList());
    }

    /** Recompute the EMA series from combined daily loads (last 400 days). */
    @Transactional
    public void recompute(Long userId) {
        LocalDate from = LocalDate.now().minusDays(LOOKBACK_DAYS);
        boolean garminConnected = garminClientFactory.isConnected(userId);
        // [ctlLoad, atlLoad] per day — Intervals splits them per activity
        // (e.g. WeightTraining contributes to fatigue but not fitness), so
        // the EMA must consume two separate series to match upstream.
        Map<LocalDate, double[]> total = new TreeMap<>();
        java.util.function.BiFunction<double[], double[], double[]> ADD =
                (a, b) -> new double[]{a[0] + b[0], a[1] + b[1]};
        if (garminConnected) {
            var to = LocalDate.now().plusDays(1).atStartOfDay();
            // Authoritative: mirrored wellness ctlLoad/atlLoad per day.
            var covered = new HashSet<LocalDate>();
            for (var w : wellnessRepository
                    .findByUserIdAndWellnessDateBetweenOrderByWellnessDateAsc(
                            userId, from, LocalDate.now())) {
                try {
                    var p = objectMapper.readTree(w.getPayloadJson());
                    if (!p.hasNonNull("ctlLoad") && !p.hasNonNull("atlLoad")) continue;
                    total.merge(w.getWellnessDate(),
                            new double[]{p.path("ctlLoad").asDouble(0), p.path("atlLoad").asDouble(0)}, ADD);
                    covered.add(w.getWellnessDate());
                } catch (Exception e) {
                    log.debug("Wellness payload parse failed for {}, skipping: {}",
                            w.getWellnessDate(), e.getMessage());
                }
            }
            var local = garminActivityRepository
                    .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(
                            userId, from.minusDays(1).atStartOfDay(), to);
            // Days without wellness rows fall back to mirror-activity sums.
            // Upstream copies of Garmin sessions are never mirrored, so no
            // dedup is needed here.
            for (var a : intervalsActivityRepository
                    .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalDesc(
                            userId, from.atStartOfDay(), to)) {
                if (a.getStartDateLocal() == null || a.getTrainingLoad() == null) continue;
                LocalDate d = a.getStartDateLocal().toLocalDate();
                if (covered.contains(d)) continue;
                total.merge(d, new double[]{a.getTrainingLoad(), a.getTrainingLoad()}, ADD);
            }
            // On wellness-covered days, linked Garmin sessions are already
            // inside the upstream sums. On uncovered days (and for unlinked
            // sessions) the local Garmin load is the only source.
            for (GarminActivity g : local) {
                if (Boolean.TRUE.equals(g.getManual())
                        || g.getTrainingLoad() == null || g.getStartDateLocal() == null) continue;
                LocalDate d = g.getStartDateLocal().toLocalDate();
                if (covered.contains(d) && g.getIntervalsActivityId() != null
                        && !g.getIntervalsActivityId().isBlank()) continue;
                total.merge(d, new double[]{g.getTrainingLoad(), g.getTrainingLoad()}, ADD);
            }
        } else {
            for (UserDailyLoad r : dailyLoadRepository
                    .findByUserIdAndLoadDateGreaterThanEqual(userId, from)) {
                total.merge(r.getLoadDate(),
                        new double[]{r.getTrainingLoad(), r.getTrainingLoad()}, ADD);
            }
        }
        if (total.isEmpty()) return;
        // EMA must start from zero-load days too: walk each calendar day
        LocalDate first = total.keySet().iterator().next();
        LocalDate today = LocalDate.now();
        // Preload every fitness row the walk can touch — the day series
        // itself plus the 7-day ramp lookbehind — in one query instead of
        // two per-day lookups.
        var existing = new HashMap<LocalDate, UserFitness>();
        for (var r : fitnessRepository
                .findByUserIdAndFitnessDateBetweenOrderByFitnessDateAsc(
                        userId, first.minusDays(7), today)) {
            existing.put(r.getFitnessDate(), r);
        }
        // seed from previous fitness row if exists (continuity across lookback),
        // or from the seeded Intervals CTL/ATL baseline row
        double ctl = 0, atl = 0;
        UserFitness seed = fitnessRepository
                .findTopByUserIdAndFitnessDateBeforeOrderByFitnessDateDesc(userId, first)
                .orElse(null);
        if (seed != null) {
            ctl = seed.getCtl();
            atl = seed.getAtl();
        }
        // Intervals.icu convention: exact exponential decay, not linear 1/tau
        double ctlFactor = 1 - Math.exp(-1.0 / 42);
        double atlFactor = 1 - Math.exp(-1.0 / 7);
        var dirty = new java.util.ArrayList<UserFitness>();
        for (LocalDate d = first; !d.isAfter(today); d = d.plusDays(1)) {
            double[] loads = total.getOrDefault(d, new double[]{0, 0});
            ctl += (loads[0] - ctl) * ctlFactor;
            atl += (loads[1] - atl) * atlFactor;
            double tsb = ctl - atl;
            Double ramp = null;
            // Days already walked this run hold the updated entity — same
            // semantics as the previous per-day repository reads.
            UserFitness prev7 = existing.get(d.minusDays(7));
            if (prev7 != null) ramp = (ctl - prev7.getCtl()) / 7.0;
            UserFitness row = existing.get(d);
            if (row != null && rowUnchanged(row, loads[1], ctl, atl, tsb, ramp)) continue;
            if (row == null) {
                row = UserFitness.builder().userId(userId).fitnessDate(d).build();
                existing.put(d, row); // later days see it via the ramp lookup
            }
            row.setDailyLoad(loads[1]);
            row.setCtl(ctl);
            row.setAtl(atl);
            row.setTsb(tsb);
            row.setRampRate(ramp);
            dirty.add(row);
        }
        fitnessRepository.saveAll(dirty);
    }

    /** Nothing to write when the recomputed values match the stored row. */
    private boolean rowUnchanged(UserFitness row, double load, double ctl,
                                 double atl, double tsb, Double ramp) {
        return eq(row.getDailyLoad(), load) && eq(row.getCtl(), ctl)
                && eq(row.getAtl(), atl) && eq(row.getTsb(), tsb)
                && java.util.Objects.equals(row.getRampRate(), ramp);
    }

    private boolean eq(Double a, double b) {
        return a != null && Math.abs(a - b) < 1e-6;
    }

}
