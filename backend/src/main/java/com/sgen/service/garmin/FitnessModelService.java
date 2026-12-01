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

    /** Same but optionally skips the expensive EMA recompute (backfill loops). */
    @Transactional
    public void recordIntervalsLoads(Long userId, JsonNode activities, boolean recompute) {
        if (activities == null || !activities.isArray()) return;
        List<GarminActivity> localGarmin = localRealActivities(userId);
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
        byDay.forEach((d, acc) -> {
            UserDailyLoad row = dailyLoadRepository
                    .findByUserIdAndLoadDateAndSource(userId, d, "INTERVALS")
                    .orElseGet(() -> UserDailyLoad.builder().userId(userId).loadDate(d).source("INTERVALS").build());
            row.setTrainingLoad(acc[0]);
            row.setActivityCount((int) acc[1]);
            dailyLoadRepository.save(row);
        });
        recompute(userId);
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
            List<GarminActivity> localGarmin = localRealActivities(userId);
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
                if (row != null) dailyLoadRepository.delete(row);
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
     * continues seamlessly instead of starting at zero. Only writes a seed
     * row when nothing exists before that date.
     */
    @Transactional
    public void seedFromIntervalsWellness(Long userId, JsonNode wellness) {
        if (wellness == null || !wellness.isArray()) return;
        JsonNode latest = null;
        for (JsonNode w : wellness) {
            if (w.path("ctl").asDouble(0) > 0 && latest == null) latest = w;
            if (w.path("ctl").asDouble(0) > 0) {
                if (latest == null || w.path("id").asText("").compareTo(latest.path("id").asText("")) > 0) {
                    latest = w;
                }
            }
        }
        if (latest == null) return;
        LocalDate seedDate;
        try { seedDate = LocalDate.parse(latest.path("id").asText().substring(0, 10)); }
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
        return garminActivityRepository
                .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(
                        userId, java.time.LocalDateTime.of(2000, 1, 1, 0, 0),
                        java.time.LocalDateTime.now().plusDays(1))
                .stream()
                .filter(a -> !Boolean.TRUE.equals(a.getManual()))
                .collect(java.util.stream.Collectors.toList());
    }

    /**
     * Mirror row duplicates a stored Garmin activity when the starts match
     * (+-120s, same as the feed merge) or sit within +-4000s with matching
     * duration (+-10%) — uploaded copies land exactly +1h in the mirror
     * because their stored local time is UTC, so the strict window alone
     * would let them double-count.
     */
    private boolean duplicatesGarmin(IntervalsActivity m, List<GarminActivity> local) {
        if (m.getStartDateLocal() == null) return false;
        for (GarminActivity g : local) {
            // Manual activities are excluded from GARMIN daily loads, so
            // their mirror copies carry the real Intervals load — keep them.
            if (Boolean.TRUE.equals(g.getManual()) || g.getStartDateLocal() == null) continue;
            long dt = Math.abs(java.time.Duration.between(
                    m.getStartDateLocal(), g.getStartDateLocal()).getSeconds());
            if (dt <= 120) return true;
            if (dt <= 4000) {
                double d1 = m.getMovingTimeS() != null ? m.getMovingTimeS() : 0;
                double d2 = g.getDurationS() != null ? g.getDurationS() : 0;
                if (d1 > 0 && d2 > 0 && Math.abs(d1 - d2) / Math.max(d1, d2) <= 0.10) return true;
            }
        }
        return false;
    }

    /** Recompute the EMA series from combined daily loads (last 400 days). */
    @Transactional
    public void recompute(Long userId) {
        LocalDate from = LocalDate.now().minusDays(LOOKBACK_DAYS);
        boolean garminConnected = garminClientFactory.isConnected(userId);
        List<UserDailyLoad> rows = dailyLoadRepository.findByUserIdAndLoadDateGreaterThanEqual(userId, from);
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
                } catch (Exception ignored) {}
            }
            var local = garminActivityRepository
                    .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(
                            userId, from.minusDays(1).atStartOfDay(), to);
            // Days without wellness rows: deduped mirror-activity sums.
            for (var a : intervalsActivityRepository
                    .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalDesc(
                            userId, from.atStartOfDay(), to)) {
                if (a.getStartDateLocal() == null || a.getTrainingLoad() == null) continue;
                LocalDate d = a.getStartDateLocal().toLocalDate();
                if (covered.contains(d) || duplicatesGarmin(a, local)) continue;
                total.merge(d, new double[]{a.getTrainingLoad(), a.getTrainingLoad()}, ADD);
            }
            // Garmin sessions already represented upstream are inside the
            // wellness sums — only unlinked, non-manual activities add load.
            for (GarminActivity g : local) {
                if (Boolean.TRUE.equals(g.getManual())
                        || g.getTrainingLoad() == null || g.getStartDateLocal() == null) continue;
                if (g.getIntervalsActivityId() != null && !g.getIntervalsActivityId().isBlank()) continue;
                total.merge(g.getStartDateLocal().toLocalDate(),
                        new double[]{g.getTrainingLoad(), g.getTrainingLoad()}, ADD);
            }
        } else {
            for (UserDailyLoad r : rows) {
                total.merge(r.getLoadDate(),
                        new double[]{r.getTrainingLoad(), r.getTrainingLoad()}, ADD);
            }
        }
        if (total.isEmpty()) return;
        // EMA must start from zero-load days too: walk each calendar day
        LocalDate first = total.keySet().iterator().next();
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
        for (LocalDate d = first; !d.isAfter(LocalDate.now()); d = d.plusDays(1)) {
            double[] loads = total.getOrDefault(d, new double[]{0, 0});
            double load = loads[1];
            ctl += (loads[0] - ctl) * ctlFactor;
            atl += (loads[1] - atl) * atlFactor;
            double tsb = ctl - atl;
            Double ramp = null;
            UserFitness prev7 = fitnessRepository.findByUserIdAndFitnessDate(userId, d.minusDays(7)).orElse(null);
            if (prev7 != null) ramp = (ctl - prev7.getCtl()) / 7.0;
            final double fCtl = ctl;
            final LocalDate fd = d;
            UserFitness row = fitnessRepository.findByUserIdAndFitnessDate(userId, fd)
                    .orElseGet(() -> UserFitness.builder().userId(userId).fitnessDate(fd).build());
            row.setDailyLoad(load);
            row.setCtl(fCtl);
            row.setAtl(atl);
            row.setTsb(tsb);
            row.setRampRate(ramp);
            fitnessRepository.save(row);
        }
    }

}
