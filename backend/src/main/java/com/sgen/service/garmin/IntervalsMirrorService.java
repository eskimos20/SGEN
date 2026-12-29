package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sgen.entity.IntervalsActivity;
import com.sgen.entity.IntervalsActivityStreams;
import com.sgen.repository.IntervalsActivityRepository;
import com.sgen.repository.IntervalsActivityStreamsRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Activity rows of the mirror plus the incremental top-up orchestration
 * ({@link #topUpMirror}). Wellness, events, athlete profile and keyed
 * documents live in their own mirror services — this class wires them
 * into the top-up cycle and owns everything around
 * intervals_activities / intervals_activity_streams.
 * Upserts by (user_id, activity_id) — safe to re-run.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class IntervalsMirrorService {

    private final IntervalsActivityRepository activityRepository;
    private final IntervalsActivityStreamsRepository streamsRepository;
    private final com.sgen.repository.GarminActivityRepository garminActivityRepository;
    private final com.sgen.repository.UserDailyLoadRepository dailyLoadRepository;
    private final ObjectMapper objectMapper;
    private final org.springframework.context.ApplicationEventPublisher eventPublisher;
    private final FitnessModelService fitnessModelService;
    private final com.sgen.service.IntervalsApiClient intervalsApi;
    private final MirrorPayloads payloads;
    private final IntervalsWellnessMirror wellnessMirror;
    private final IntervalsEventMirror eventMirror;

    /**
     * Minimum interval between mirror top-ups per user. Every read path
     * calls {@link #topUpMirror} before serving — without throttling, each
     * page load would cost upstream GETs plus the full
     * upsert/link/hydrate/prune cascade.
     */
    private static final java.time.Duration TOP_UP_INTERVAL = java.time.Duration.ofMinutes(10);

    /** Rolling event-sync window: recent history + planned workouts ahead. */
    private static final int EVENTS_LOOKBACK_DAYS = 30;
    private static final int EVENTS_LOOKAHEAD_DAYS = 180;

    /** userId -> last top-up start. In-memory: a restart simply tops up again. */
    private final java.util.Map<Long, java.time.Instant> lastTopUp =
            new java.util.concurrent.ConcurrentHashMap<>();

    /**
     * True when this user is due for a top-up. Marks the slot atomically so
     * concurrent requests cannot run two top-ups at once, and marks it
     * <em>before</em> the work starts so a slow or failed run never turns
     * into a retry storm — the mirror keeps serving local data meanwhile.
     */
    private synchronized boolean topUpDue(Long userId) {
        var now = java.time.Instant.now();
        var last = lastTopUp.get(userId);
        if (last != null && last.plus(TOP_UP_INTERVAL).isAfter(now)) return false;
        lastTopUp.put(userId, now);
        return true;
    }

    /**
     * Incremental mirror top-up: activities, events and wellness, at most
     * once per {@link #TOP_UP_INTERVAL} per user. Called on the read path
     * (inside try/catch by callers) so a failure must never block serving
     * the mirror.
     */
    public void topUpMirror(Long userId,
            org.springframework.web.reactive.function.client.WebClient client,
            String athleteId, String newest) throws Exception {
        if (!topUpDue(userId)) return;
        topUpActivities(userId, client, athleteId, newest);
        topUpEvents(userId, client, athleteId);
    }

    /**
     * Fetches Intervals activities newer than the mirror's newest
     * start_date (minus a 14-day overlap for late arrivals) and upserts
     * them. Needed because the Garmin Health API never forwards
     * third-party (Zwift/Strava) activities via push — they only reach us
     * through Intervals.
     */
    private void topUpActivities(Long userId,
            org.springframework.web.reactive.function.client.WebClient client,
            String athleteId, String newest) throws Exception {
        var newestRow = activityRepository.findTop1ByUserIdOrderByStartDateLocalDesc(userId).orElse(null);
        if (newestRow == null) return;
        var newestStart = newestRow.getStartDateLocal();
        var oldest = newestStart != null ? newestStart.minusDays(14).toLocalDate() : java.time.LocalDate.of(1970, 1, 1);
        var root = intervalsApi.getJson(client, uriBuilder -> uriBuilder
                .path("/api/v1/athlete/{id}/activities")
                .queryParam("oldest", oldest)
                .queryParam("newest", newest)
                .build(athleteId));
        if (root == null || !root.isArray()) return;
        // Upstream copies of local Garmin sessions are never mirrored —
        // they get linked via intervals_activity_id instead, so the same
        // session can never exist twice in the DB.
        var copyIds = linkGarminActivities(userId, root, oldest, newest);
        int saved = 0;
        var keepIds = new java.util.HashSet<String>();
        for (var node : root) {
            String aid = node.path("id").asText("");
            keepIds.add(aid);
            if (copyIds.contains(aid)) continue;
            try { saveActivity(userId, node); saved++; }
            catch (Exception e) { log.debug("Incremental mirror refresh skipped one row: {}", e.getMessage()); }
        }
        deleteMirrorCopies(userId, copyIds);
        hydrateMissingStreams(userId, client, root, copyIds);
        if (saved > 0) {
            log.debug("Activity mirror top-up: {} rows from Intervals (oldest {}) for user {}",
                    saved, oldest, userId);
        }
        // Reconcile upstream deletes: mirror rows in the fetched window that
        // no longer exist on Intervals would otherwise ghost into loads.
        pruneActivities(userId, oldest.atStartOfDay(),
                java.time.LocalDate.parse(newest).plusDays(1).atStartOfDay(), keepIds);
        // Wellness rows carry the authoritative ctlLoad/atlLoad the fitness
        // model needs — refresh them in the same window.
        try {
            var wellness = intervalsApi.getJson(client, uriBuilder -> uriBuilder
                    .path("/api/v1/athlete/{id}/wellness")
                    .queryParam("oldest", oldest)
                    .queryParam("newest", newest)
                    .build(athleteId));
            wellnessMirror.saveWellness(userId, wellness);
        } catch (Exception e) {
            log.debug("Wellness top-up skipped: {}", e.getMessage());
        }
    }

    /**
     * Hydrates streams/intervals for newly mirrored activities — the
     * mirror is the only data source for Garmin-connected users, and
     * detail views render empty power/decoupling graphs without them.
     */
    private void hydrateMissingStreams(Long userId,
            org.springframework.web.reactive.function.client.WebClient client,
            JsonNode activities, java.util.Set<String> copyIds) {
        // One batch query for the whole candidate set — a per-activity
        // lookup here turned every top-up into an N+1.
        java.util.Map<String, JsonNode> candidates = new java.util.LinkedHashMap<>();
        for (var node : activities) {
            String aid = node.path("id").asText("");
            if (!aid.isBlank() && !copyIds.contains(aid)) candidates.put(aid, node);
        }
        if (candidates.isEmpty()) return;
        java.util.Set<String> alreadyHydrated = new java.util.HashSet<>();
        for (var s : streamsRepository.findByUserIdAndActivityIdIn(userId, candidates.keySet())) {
            if (s.getStreamsJson() != null) alreadyHydrated.add(s.getActivityId());
        }
        for (var entry : candidates.entrySet()) {
            String aid = entry.getKey();
            if (alreadyHydrated.contains(aid)) continue;
            var node = entry.getValue();
            try {
                String streamsJson = intervalsApi.getString(client, "/api/v1/activity/{id}/streams", aid);
                String intervalsJson = null;
                try {
                    intervalsJson = intervalsApi.getString(client, "/api/v1/activity/{id}/intervals", aid);
                } catch (Exception e) { log.debug("No intervals for {}: {}", aid, e.getMessage()); }
                saveStreams(userId, aid,
                        streamsJson != null ? objectMapper.readTree(streamsJson) : null,
                        intervalsJson != null ? objectMapper.readTree(intervalsJson) : null,
                        node.path("type").asText(null));
            } catch (Exception e) {
                log.debug("Top-up streams hydration skipped for {}: {}", aid, e.getMessage());
            }
        }
    }

    /**
     * Rolling-window event sync on the same throttle as the activity
     * top-up. Upstream events absent from the mirror are saved, events
     * created locally keep their negative local ids (saveEvents merges the
     * upstream copy via {@code sgen_intervals_id} instead of duplicating
     * the row), and mirror rows deleted upstream are pruned.
     */
    private void topUpEvents(Long userId,
            org.springframework.web.reactive.function.client.WebClient client,
            String athleteId) {
        try {
            var oldest = java.time.LocalDate.now().minusDays(EVENTS_LOOKBACK_DAYS);
            var newest = java.time.LocalDate.now().plusDays(EVENTS_LOOKAHEAD_DAYS);
            var events = intervalsApi.getJson(client, uriBuilder -> uriBuilder
                    .path("/api/v1/athlete/{id}/events")
                    .queryParam("oldest", oldest)
                    .queryParam("newest", newest)
                    .build(athleteId));
            if (events == null || !events.isArray()) return;
            eventMirror.saveEvents(userId, events);
            var keepIds = new java.util.HashSet<String>();
            for (var ev : events) {
                String id = ev.path("id").asText("");
                if (!id.isBlank()) keepIds.add(id);
            }
            eventMirror.pruneEvents(userId, oldest.atStartOfDay(), newest.plusDays(1).atStartOfDay(), keepIds);
        } catch (Exception e) {
            log.debug("Events top-up skipped: {}", e.getMessage());
        }
    }

    /**
     * Link local Garmin activities to their upstream Intervals copies so the
     * fitness model can skip sessions Intervals already scores, and return
     * the upstream ids that must never be mirrored. Uploaded copies start
     * exactly +1h off (UTC stored as local); Strava/Garmin-sync stubs carry
     * only id+start_date_local and match on the shifted time.
     */
    private java.util.Set<String> linkGarminActivities(Long userId, JsonNode root,
            java.time.LocalDate oldest, String newest) {
        var copyIds = new java.util.HashSet<String>();
        boolean linkedNew = false;
        try {
            var gacts = garminActivityRepository
                    .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(
                            userId, oldest.minusDays(1).atStartOfDay(),
                            java.time.LocalDate.parse(newest).plusDays(1).atStartOfDay());
            for (var g : gacts) {
                if (g.getIntervalsActivityId() != null && !g.getIntervalsActivityId().isBlank())
                    copyIds.add(g.getIntervalsActivityId());
            }
            for (var node : root) {
                String upId = node.path("id").asText("");
                String ds = node.path("start_date_local").asText("");
                if (upId.isBlank() || ds.length() < 19) continue;
                java.time.LocalDateTime upStart;
                try { upStart = java.time.LocalDateTime.parse(ds.substring(0, 19)); }
                catch (Exception e) { continue; }
                double upDur = node.path("moving_time").asDouble(node.path("elapsed_time").asDouble(0));
                for (var g : gacts) {
                    if (g.getIntervalsActivityId() != null && !g.getIntervalsActivityId().isBlank()) continue;
                    if (g.getStartDateLocal() == null) continue;
                    long dt = Math.abs(java.time.Duration.between(upStart, g.getStartDateLocal()).getSeconds());
                    double gd = g.getDurationS() != null ? g.getDurationS() : 0;
                    boolean match = dt <= 120
                            || (dt <= 4000 && upDur > 0 && gd > 0 && Math.abs(upDur - gd) / Math.max(upDur, gd) <= 0.10)
                            || (upDur <= 0 && dt >= 3480 && dt <= 3720);
                    if (match) {
                        g.setIntervalsActivityId(upId);
                        garminActivityRepository.save(g);
                        copyIds.add(upId);
                        linkedNew = true;
                    }
                }
            }
        } catch (Exception e) {
            log.debug("Garmin-upstream linking skipped: {}", e.getMessage());
        }
        // A new link flips that Garmin session's day to "covered by
        // Intervals" — the fitness EMA skips it on the next recompute.
        if (linkedNew) fitnessModelService.markForRecompute(userId);
        return copyIds;
    }

    /**
     * Drop any mirror rows that turned out to be copies of local Garmin
     * sessions — the linked Garmin row is the single canonical record.
     */
    private void deleteMirrorCopies(Long userId, java.util.Set<String> copyIds) {
        for (String aid : copyIds) {
            var row = activityRepository.findByUserIdAndActivityId(userId, aid).orElse(null);
            if (row == null) continue;
            try {
                activityRepository.deleteByUserIdAndActivityId(userId, aid);
                streamsRepository.deleteByUserIdAndActivityId(userId, aid);
                eventPublisher.publishEvent(new ActivityRemovedEvent(userId, aid));
                if (row.getStartDateLocal() != null) {
                    dailyLoadRepository.deleteByUserIdAndLoadDateAndSource(
                            userId, row.getStartDateLocal().toLocalDate(), "INTERVALS");
                }
                fitnessModelService.markForRecompute(userId);
            } catch (Exception e) {
                log.debug("Mirror copy delete skipped for {}: {}", aid, e.getMessage());
            }
        }
    }

    /**
     * Providers whose data Intervals does not (or may stop) exposing through
     * its API — Strava is already restricted, Garmin is restricted by the new
     * policy. Mirror rows from these sources are never pruned on absence, and
     * stripped response shells never overwrite stored payloads.
     */
    private static final java.util.Set<String> PROTECTED_SOURCES =
            java.util.Set.of("GARMIN_CONNECT", "STRAVA");

    /** Restricted providers return stripped shells: source set but name/type empty. */
    private boolean isRestrictedShell(JsonNode a) {
        return PROTECTED_SOURCES.contains(a.path("source").asText(""))
                && a.path("name").asText("").isEmpty()
                && a.path("type").asText("").isEmpty();
    }

    /** Persist an Intervals activity JSON; merges into an existing payload so a
     *  stripped response can never clobber stored fields. */
    public void saveActivity(Long userId, JsonNode a) {
        mergeActivityPayload(userId, a);
    }

    /** Persist already-fetched streams/intervals JSON for one activity. */
    public void saveStreams(Long userId, String activityId, JsonNode streams, JsonNode intervals) {
        saveStreams(userId, activityId, streams, intervals, null);
    }

    /** Persist already-fetched streams/intervals JSON for one activity. */
    public void saveStreams(Long userId, String activityId, JsonNode streams, JsonNode intervals, String activityType) {
        if (activityId == null || activityId.isBlank() || (streams == null && intervals == null)) return;
        try {
            var row = streamsRepository.findByUserIdAndActivityId(userId, activityId)
                    .orElseGet(() -> IntervalsActivityStreams.builder().userId(userId).activityId(activityId).build());
            if (streams != null) {
                String trimType = activityType != null ? activityType : activityTypeFor(userId, activityId);
                GpsTrackTrimmer.trimStreamsArray(streams, trimType);
                payloads.sanitizePayloadPii(streams);
                row.setStreamsJson(objectMapper.writeValueAsString(streams));
                // Precompute per-activity curves at persist time so curve history
                // merges tiny precomputed objects instead of re-parsing streams.
                var normalized = com.sgen.service.garmin.CurveCalculator.normalizeStreams(streams);
                if (normalized != null) {
                    var curves = com.sgen.service.garmin.CurveCalculator.computeCurves(
                            normalized, "watts", "heartrate", "velocity_smooth");
                    if (!curves.isEmpty()) row.setCurvesJson(objectMapper.writeValueAsString(curves));
                }
            }
            if (intervals != null) {
                payloads.sanitizePayloadPii(intervals);
                row.setIntervalsJson(objectMapper.writeValueAsString(intervals));
            }
            // New rows created for an intervals-only write still need valid
            // streams_json (NOT NULL column) — an empty stream set is fine.
            if (row.getStreamsJson() == null) {
                row.setStreamsJson("[]");
            }
            streamsRepository.save(row);
            if (streams != null && !streams.isEmpty()) {
                eventPublisher.publishEvent(new StreamsPersistedEvent(userId, activityId));
            }
        } catch (Exception e) {
            log.debug("Mirror persist streams for {} failed: {}", activityId, e.getMessage());
        }
    }

    /** Activity type used to decide whether GPS trimming applies. */
    private String activityTypeFor(Long userId, String activityId) {
        try {
            var row = activityRepository.findByUserIdAndActivityId(userId, activityId).orElse(null);
            if (row == null) return null;
            if (row.getActivityType() != null && !row.getActivityType().isBlank()) return row.getActivityType();
            return objectMapper.readTree(row.getPayloadJson()).path("type").asText(null);
        } catch (Exception e) {
            return null;
        }
    }

    /** Raw stored streams payload for an activity, or null. */
    public String findStreamsJson(Long userId, String activityId) {
        return streamsRepository.findByUserIdAndActivityId(userId, activityId)
                .map(com.sgen.entity.IntervalsActivityStreams::getStreamsJson)
                .filter(s -> s != null && !s.isBlank()).orElse(null);
    }

    /**
     * Merge a partial (fields-limited) Intervals activity payload into the
     * stored row — used by endpoints that only request a subset of fields so
     * the full payload is never clobbered. Creates the row when missing.
     * Skips the write (and the daily-load recompute) when the merged payload
     * is identical to the stored one.
     */
    public void mergeActivityPayload(Long userId, JsonNode a) {
        try {
            String id = a.path("id").asText("");
            if (id.isBlank() || isRestrictedShell(a)) return;
            var row = activityRepository.findByUserIdAndActivityId(userId, id)
                    .orElseGet(() -> IntervalsActivity.builder().userId(userId).activityId(id).build());
            ObjectNode merged = payloads.mergeJson(row.getPayloadJson(), a);
            String ds = merged.path("start_date_local").asText("");
            if (ds.length() >= 19) row.setStartDateLocal(java.time.LocalDateTime.parse(ds.substring(0, 19)));
            if (merged.hasNonNull("moving_time")) row.setMovingTimeS(merged.get("moving_time").asInt());
            row.setTrainingLoad(merged.path("icu_training_load").asDouble(0));
            if (merged.hasNonNull("type")) row.setActivityType(merged.get("type").asText());
            payloads.sanitizePayloadPii(merged);
            String newPayload = objectMapper.writeValueAsString(merged);
            if (row.getId() != null && newPayload.equals(row.getPayloadJson())) return;
            row.setPayloadJson(newPayload);
            activityRepository.save(row);
            // Any ingest path updates that day's INTERVALS daily load —
            // the fitness model reads it on the next recompute.
            if (row.getStartDateLocal() != null) {
                fitnessModelService.recordIntervalsLoadForDate(userId, row.getStartDateLocal().toLocalDate());
            }
        } catch (Exception e) {
            log.debug("Mirror merge activity failed: {}", e.getMessage());
        }
    }

    /**
     * Delete mirror activities in [from,to] whose ids are absent from keepIds
     * (removed upstream). Also drops their streams row and the INTERVALS
     * daily-load row for that date — recordIntervalsLoads rebuilds it when a
     * surviving activity remains on the same day.
     */
    @org.springframework.transaction.annotation.Transactional
    public void pruneActivities(Long userId, java.time.LocalDateTime from,
                                java.time.LocalDateTime to, java.util.Set<String> keepIds) {
        try {
            for (var row : activityRepository
                    .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalDesc(userId, from, to)) {
                if (keepIds.contains(row.getActivityId())) continue;
                // Absence only proves deletion for sources Intervals still
                // serves — restricted providers may be filtered from the API.
                String source = null;
                try {
                    source = objectMapper.readTree(row.getPayloadJson()).path("source").asText(null);
                } catch (Exception e) {
                    log.debug("Mirror activity {} payload unparsable, skipping prune: {}",
                            row.getActivityId(), e.getMessage());
                }
                if (source == null || PROTECTED_SOURCES.contains(source)) continue;
                activityRepository.deleteByUserIdAndActivityId(userId, row.getActivityId());
                streamsRepository.deleteByUserIdAndActivityId(userId, row.getActivityId());
                eventPublisher.publishEvent(new ActivityRemovedEvent(userId, row.getActivityId()));
                if (row.getStartDateLocal() != null) {
                    dailyLoadRepository.deleteByUserIdAndLoadDateAndSource(
                            userId, row.getStartDateLocal().toLocalDate(), "INTERVALS");
                }
                fitnessModelService.markForRecompute(userId);
                log.debug("Pruned mirror activity {} (deleted upstream)", row.getActivityId());
            }
        } catch (Exception e) {
            log.debug("Mirror activity prune failed: {}", e.getMessage());
        }
    }

    /** Drop the INTERVALS daily-load row for a date — recordIntervalsLoads
     *  rebuilds it from the surviving activities on next fetch. */
    public void deleteIntervalsDailyLoad(Long userId, java.time.LocalDate date) {
        try {
            dailyLoadRepository.deleteByUserIdAndLoadDateAndSource(userId, date, "INTERVALS");
            fitnessModelService.markForRecompute(userId);
        } catch (Exception e) {
            log.debug("Daily-load delete failed for {} on {}: {}", userId, date, e.getMessage());
        }
    }
}
