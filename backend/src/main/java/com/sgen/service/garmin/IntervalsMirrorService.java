package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sgen.entity.IntervalsActivity;
import com.sgen.entity.IntervalsActivityStreams;
import com.sgen.entity.IntervalsEvent;
import com.sgen.entity.IntervalsWellness;
import com.sgen.repository.IntervalsActivityRepository;
import com.sgen.repository.IntervalsActivityStreamsRepository;
import com.sgen.repository.IntervalsEventRepository;
import com.sgen.repository.IntervalsWellnessRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Writes verbatim Intervals.icu payloads into the local mirror tables
 * (intervals_activities / intervals_activity_streams / intervals_events).
 * Shared by the historical backfill and the on-demand fetch fallback for
 * Garmin-connected users whose mirror is still empty.
 * Upserts by (user_id, activity_id/event_id) — safe to re-run.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class IntervalsMirrorService {

    private final IntervalsActivityRepository activityRepository;
    private final IntervalsActivityStreamsRepository streamsRepository;
    private final IntervalsEventRepository eventRepository;
    private final IntervalsWellnessRepository wellnessRepository;
    private final com.sgen.repository.GarminActivityRepository garminActivityRepository;
    private final com.sgen.repository.IntervalsDocumentRepository documentRepository;
    private final com.sgen.repository.UserDailyLoadRepository dailyLoadRepository;
    private final com.sgen.repository.IntervalsAthleteMirrorRepository athleteMirrorRepository;
    private final ObjectMapper objectMapper;
    private final org.springframework.context.ApplicationEventPublisher eventPublisher;
    private final FitnessModelService fitnessModelService;
    private final com.sgen.service.IntervalsApiClient intervalsApi;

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
            saveWellness(userId, wellness);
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
        for (var node : activities) {
            String aid = node.path("id").asText("");
            if (aid.isBlank() || copyIds.contains(aid)) continue;
            try {
                if (streamsRepository.findByUserIdAndActivityId(userId, aid)
                        .map(s -> s.getStreamsJson() != null).orElse(false)) continue;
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
            saveEvents(userId, events);
            var keepIds = new java.util.HashSet<String>();
            for (var ev : events) {
                String id = ev.path("id").asText("");
                if (!id.isBlank()) keepIds.add(id);
            }
            pruneEvents(userId, oldest.atStartOfDay(), newest.plusDays(1).atStartOfDay(), keepIds);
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

    public boolean hasActivities(Long userId) {
        return activityRepository.countByUserId(userId) > 0;
    }

    public boolean hasEvents(Long userId) {
        return eventRepository.countByUserId(userId) > 0;
    }

    public boolean hasWellness(Long userId) {
        return wellnessRepository.countByUserId(userId) > 0;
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
                sanitizePayloadPii(streams);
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
                sanitizePayloadPii(intervals);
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

    /** Persist every row of an Intervals wellness array (id = ISO date). */
    public void saveWellness(Long userId, JsonNode wellness) {
        if (wellness == null || !wellness.isArray() || wellness.isEmpty()) return;
        var existing = existingWellness(userId, wellness);
        for (JsonNode w : wellness) {
            saveWellnessNode(userId, w, existing);
        }
    }

    /** Persist wellness rows already converted to Maps (CalendarController path). */
    public void saveWellnessRows(Long userId, java.util.List<java.util.Map<String, Object>> rows) {
        if (rows == null || rows.isEmpty()) return;
        JsonNode batch = objectMapper.valueToTree(rows);
        var existing = existingWellness(userId, batch);
        for (JsonNode w : batch) {
            saveWellnessNode(userId, w, existing);
        }
    }

    /** One query for all rows the batch may already have stored. */
    private java.util.Map<java.time.LocalDate, IntervalsWellness> existingWellness(Long userId, JsonNode wellnessArray) {
        var dates = new java.util.ArrayList<java.time.LocalDate>();
        for (JsonNode w : wellnessArray) {
            String id = w.path("id").asText("");
            if (id.length() >= 10) dates.add(java.time.LocalDate.parse(id.substring(0, 10)));
        }
        var map = new java.util.HashMap<java.time.LocalDate, IntervalsWellness>();
        if (!dates.isEmpty()) {
            for (var r : wellnessRepository.findByUserIdAndWellnessDateIn(userId, dates)) {
                map.put(r.getWellnessDate(), r);
            }
        }
        return map;
    }

    private void saveWellnessNode(Long userId, JsonNode w,
                                  java.util.Map<java.time.LocalDate, IntervalsWellness> existing) {
        try {
            String id = w.path("id").asText("");
            if (id.length() < 10) return;
            java.time.LocalDate date = java.time.LocalDate.parse(id.substring(0, 10));
            sanitizePayloadPii(w);
            var row = existing.getOrDefault(date,
                    IntervalsWellness.builder().userId(userId).wellnessDate(date).build());
            // Merge so a stripped response can't wipe stored fields.
            row.setPayloadJson(objectMapper.writeValueAsString(
                    mergeJson(row.getPayloadJson(), w)));
            projectWellnessFields(row, w);
            wellnessRepository.save(row);
        } catch (Exception e) {
            log.debug("Mirror persist wellness failed: {}", e.getMessage());
        }
    }

    /** Verbatim wellness payloads for a range — same List<Map> shape the API path produces. */
    public java.util.List<java.util.Map<String, Object>> findWellnessPayloads(
            Long userId, java.time.LocalDate from, java.time.LocalDate to) {
        var out = new java.util.ArrayList<java.util.Map<String, Object>>();
        for (var row : wellnessRepository
                .findByUserIdAndWellnessDateBetweenOrderByWellnessDateAsc(userId, from, to)) {
            if (Boolean.TRUE.equals(row.getProjected())) {
                out.add(projectedWellnessMap(row));
                continue;
            }
            try {
                @SuppressWarnings("unchecked")
                var m = objectMapper.readValue(row.getPayloadJson(), java.util.Map.class);
                out.add(m);
            } catch (Exception e) {
                log.debug("Mirror wellness parse failed: {}", e.getMessage());
            }
        }
        return out;
    }

    /** Athlete profile row, or null. kind: "athlete" | "sport-settings". */
    public String findAthleteJson(Long userId, String kind) {
        return athleteMirrorRepository.findByUserId(userId)
                .map(m -> "sport-settings".equals(kind) ? m.getSportSettingsJson() : m.getAthleteJson())
                .filter(s -> s != null && !s.isBlank()).orElse(null);
    }

    /** True when the stored athlete row is fresher than the given age (hours). */
    public boolean athleteMirrorFresh(Long userId, long maxAgeHours) {
        return athleteMirrorRepository.findByUserId(userId)
                .map(m -> m.getUpdatedAt() != null
                        && m.getUpdatedAt().isAfter(java.time.LocalDateTime.now().minusHours(maxAgeHours)))
                .orElse(false);
    }

    public synchronized void saveAthleteProfile(Long userId, String athleteJson, String sportSettingsJson) {
        try {
            var row = athleteMirrorRepository.findByUserId(userId)
                    .orElseGet(() -> com.sgen.entity.IntervalsAthleteMirror.builder().userId(userId).build());
            if (athleteJson != null) row.setAthleteJson(sanitizeJsonString(athleteJson));
            if (sportSettingsJson != null) row.setSportSettingsJson(sanitizeJsonString(sportSettingsJson));
            athleteMirrorRepository.save(row);
        } catch (Exception e) {
            log.debug("Mirror persist athlete failed: {}", e.getMessage());
        }
    }

    /**
     * Shallow-merge an update object into the stored payload JSON — stored
     * fields survive when the incoming payload omits them (stripped shells).
     * Returns the merged object; creates a new object when nothing is stored.
     */
    private ObjectNode mergeJson(String storedPayload, JsonNode update) throws Exception {
        if (!update.isObject()) {
            return objectMapper.valueToTree(update);
        }
        ObjectNode merged = storedPayload != null
                ? (ObjectNode) objectMapper.readTree(storedPayload)
                : objectMapper.createObjectNode();
        merged.setAll((ObjectNode) update);
        return merged;
    }

    /** Persist a wellness-bulk update into the mirror payload (field-level merge). */
    public void mergeWellnessUpdate(Long userId, java.util.Map<String, Object> update) {
        try {
            Object idObj = update.get("id");
            if (idObj == null) return;
            String id = String.valueOf(idObj);
            if (id.length() < 10) return;
            java.time.LocalDate date = java.time.LocalDate.parse(id.substring(0, 10));
            var row = wellnessRepository.findByUserIdAndWellnessDate(userId, date)
                    .orElseGet(() -> IntervalsWellness.builder().userId(userId).wellnessDate(date).build());
            ObjectNode upd = objectMapper.valueToTree(update);
            sanitizePayloadPii(upd);
            row.setPayloadJson(objectMapper.writeValueAsString(
                    mergeJson(row.getPayloadJson(), upd)));
            wellnessRepository.save(row);
        } catch (Exception e) {
            log.debug("Mirror wellness update merge failed: {}", e.getMessage());
        }
    }

    /** Raw stored streams payload for an activity, or null. */
    public String findStreamsJson(Long userId, String activityId) {
        return streamsRepository.findByUserIdAndActivityId(userId, activityId)
                .map(com.sgen.entity.IntervalsActivityStreams::getStreamsJson)
                .filter(s -> s != null && !s.isBlank()).orElse(null);
    }

    /** Stored best-efforts response for an activity, or null. */
    public String findBestEffortsJson(Long userId, String activityId) {
        return streamsRepository.findByUserIdAndActivityId(userId, activityId)
                .map(com.sgen.entity.IntervalsActivityStreams::getBestEffortsJson).orElse(null);
    }

    public void saveBestEfforts(Long userId, String activityId, String json) {
        if (activityId == null || activityId.isBlank() || json == null) return;
        try {
            var row = streamsRepository.findByUserIdAndActivityId(userId, activityId)
                    .orElseGet(() -> IntervalsActivityStreams.builder()
                            .userId(userId).activityId(activityId).streamsJson("").build());
            row.setBestEffortsJson(json);
            streamsRepository.save(row);
        } catch (Exception e) {
            log.debug("Mirror persist best-efforts for {} failed: {}", activityId, e.getMessage());
        }
    }

    /** Stored rendered PNG for an activity, or null. kind: "map" | "chart". */
    public byte[] findImage(Long userId, String activityId, String kind) {
        return streamsRepository.findByUserIdAndActivityId(userId, activityId)
                .map(s -> "chart".equals(kind) ? s.getChartPng() : s.getMapPng()).orElse(null);
    }

    public void saveImage(Long userId, String activityId, String kind, byte[] png) {
        if (activityId == null || activityId.isBlank() || png == null || png.length == 0) return;
        try {
            var row = streamsRepository.findByUserIdAndActivityId(userId, activityId)
                    .orElseGet(() -> IntervalsActivityStreams.builder()
                            .userId(userId).activityId(activityId).streamsJson("").build());
            if ("chart".equals(kind)) row.setChartPng(png); else row.setMapPng(png);
            streamsRepository.save(row);
        } catch (Exception e) {
            log.debug("Mirror persist {} image for {} failed: {}", kind, activityId, e.getMessage());
        }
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
            ObjectNode merged = mergeJson(row.getPayloadJson(), a);
            String ds = merged.path("start_date_local").asText("");
            if (ds.length() >= 19) row.setStartDateLocal(java.time.LocalDateTime.parse(ds.substring(0, 19)));
            if (merged.hasNonNull("moving_time")) row.setMovingTimeS(merged.get("moving_time").asInt());
            row.setTrainingLoad(merged.path("icu_training_load").asDouble(0));
            if (merged.hasNonNull("type")) row.setActivityType(merged.get("type").asText());
            sanitizePayloadPii(merged);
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


    /**
     * Persist every event in an Intervals events array. Upstream copies of
     * locally created events (linked via {@code sgen_intervals_id} in the
     * local payload) merge into the local-master row instead of creating a
     * second row keyed by the upstream id — without this the calendar would
     * show every locally created event twice.
     */
    public void saveEvents(Long userId, JsonNode events) {
        if (events == null || !events.isArray() || events.isEmpty()) return;
        var ids = new java.util.ArrayList<String>();
        for (JsonNode ev : events) {
            String id = ev.path("id").asText("");
            if (!id.isBlank()) ids.add(id);
        }
        var existing = new java.util.HashMap<String, IntervalsEvent>();
        if (!ids.isEmpty()) {
            for (var r : eventRepository.findByUserIdAndEventIdIn(userId, ids)) {
                existing.put(r.getEventId(), r);
            }
        }
        var linkedLocal = localEventRowsByUpstreamId(userId);
        for (JsonNode ev : events) {
            try {
                String id = ev.path("id").asText("");
                if (id.isBlank()) continue;
                var localRow = linkedLocal.get(ev.path("id").asLong(Long.MIN_VALUE));
                if (localRow != null) {
                    mergeUpstreamEventIntoLocal(userId, localRow, ev);
                    continue;
                }
                var row = existing.getOrDefault(id,
                        IntervalsEvent.builder().userId(userId).eventId(id).build());
                String ds = ev.path("start_date_local").asText("");
                if (ds.length() >= 19) row.setStartDateLocal(java.time.LocalDateTime.parse(ds.substring(0, 19)));
                row.setCategory(ev.path("category").asText(null));
                sanitizePayloadPii(ev);
                row.setPayloadJson(objectMapper.writeValueAsString(ev));
                eventRepository.save(row);
            } catch (Exception e) {
                log.debug("Mirror persist event failed: {}", e.getMessage());
            }
        }
    }

    /**
     * sgen_intervals_id -> local-master event row. The link only lives
     * inside the payload, so the rows are scanned once per ingest batch —
     * the table is small (one row per event).
     */
    private java.util.Map<Long, IntervalsEvent> localEventRowsByUpstreamId(Long userId) {
        var map = new java.util.HashMap<Long, IntervalsEvent>();
        for (var row : eventRepository.findByUserId(userId)) {
            try {
                long upstreamId = objectMapper.readTree(row.getPayloadJson())
                        .path("sgen_intervals_id").asLong(Long.MIN_VALUE);
                if (upstreamId != Long.MIN_VALUE) map.put(upstreamId, row);
            } catch (Exception e) {
                log.debug("Event {} payload unparsable, skipping upstream link: {}",
                        row.getEventId(), e.getMessage());
            }
        }
        return map;
    }

    /**
     * Merge the upstream copy into its local-master row so upstream edits
     * propagate. The negative local id stays authoritative — it is what
     * calendar_events and garmin_workout_pushes reference. Also drops any
     * legacy duplicate row keyed by the upstream id (written before the
     * link existed).
     */
    private void mergeUpstreamEventIntoLocal(Long userId, IntervalsEvent localRow, JsonNode upstream) {
        try {
            String upstreamId = upstream.path("id").asText("");
            var dup = eventRepository.findByUserIdAndEventId(userId, upstreamId).orElse(null);
            if (dup != null && !dup.getId().equals(localRow.getId())) {
                eventRepository.delete(dup);
            }
            var local = (ObjectNode) objectMapper.readTree(localRow.getPayloadJson());
            var incoming = (ObjectNode) upstream.deepCopy();
            incoming.remove("id"); // the negative local id stays authoritative
            local.setAll(incoming);
            local.put("sgen_local", true);
            local.put("sgen_intervals_id", upstream.path("id").asLong());
            sanitizePayloadPii(local);
            localRow.setPayloadJson(objectMapper.writeValueAsString(local));
            String ds = upstream.path("start_date_local").asText("");
            if (ds.length() >= 19) localRow.setStartDateLocal(java.time.LocalDateTime.parse(ds.substring(0, 19)));
            localRow.setCategory(upstream.path("category").asText(null));
            eventRepository.save(localRow);
        } catch (Exception e) {
            log.debug("Upstream merge into local event failed: {}", e.getMessage());
        }
    }

    /**
     * Delete mirror events in [from,to] whose ids are absent from keepIds
     * (removed upstream). Local-master events — negative ids or an
     * {@code sgen_local} payload marker — are never pruned: the app owns
     * them regardless of upstream state.
     */
    @org.springframework.transaction.annotation.Transactional
    public void pruneEvents(Long userId, java.time.LocalDateTime from,
                            java.time.LocalDateTime to, java.util.Set<String> keepIds) {
        try {
            for (var row : eventRepository
                    .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(userId, from, to)) {
                if (keepIds.contains(row.getEventId()) || isLocalEvent(row)) continue;
                eventRepository.delete(row);
                log.debug("Pruned mirror event {} (deleted upstream)", row.getEventId());
            }
        } catch (Exception e) {
            log.debug("Mirror event prune failed: {}", e.getMessage());
        }
    }

    /** Events created in the app carry a negative id or the sgen_local marker. */
    private boolean isLocalEvent(IntervalsEvent row) {
        try {
            if (Integer.parseInt(row.getEventId()) < 0) return true;
        } catch (NumberFormatException e) {
            // Non-numeric ids are upstream ids, not local — fall through.
        }
        try {
            return objectMapper.readTree(row.getPayloadJson()).path("sgen_local").asBoolean(false);
        } catch (Exception e) {
            return false;
        }
    }

    /** Persist a mirrored document (athlete profile, sport settings). */
    public void saveDoc(Long userId, String docKey, JsonNode doc) {
        if (doc == null || docKey == null) return;
        try {
            var row = documentRepository.findByUserIdAndDocKey(userId, docKey)
                    .orElseGet(() -> com.sgen.entity.IntervalsDocument.builder()
                            .userId(userId).docKey(docKey).build());
            sanitizePayloadPii(doc);
            row.setPayloadJson(objectMapper.writeValueAsString(doc));
            documentRepository.save(row);
        } catch (Exception e) {
            log.warn("Mirror persist doc {} failed: {}", docKey, e.getMessage());
        }
    }

    /**
     * Several consumers read {@code athlete.sportSettings}, so the
     * separately stored sport-settings doc is embedded back into the
     * athlete node at serve time. The dedicated array always wins over
     * any embedded copy — the athlete doc may carry a stale snapshot from
     * an earlier fetch while sport-settings changed independently.
     */
    public void embedSportSettings(JsonNode athlete, JsonNode sportSettings) {
        if (athlete instanceof ObjectNode a
                && sportSettings != null && sportSettings.isArray()) {
            a.set("sportSettings", sportSettings);
        }
    }

    /** True when the mirrored document was saved within maxAgeMinutes. */
    public boolean docFresh(Long userId, String docKey, long maxAgeMinutes) {
        var row = documentRepository.findByUserIdAndDocKey(userId, docKey).orElse(null);
        return row != null && row.getUpdatedAt() != null
                && row.getUpdatedAt().isAfter(java.time.LocalDateTime.now().minusMinutes(maxAgeMinutes));
    }

    /** Read a mirrored document, or null when absent. */
    public JsonNode getDoc(Long userId, String docKey) {
        try {
            var row = documentRepository.findByUserIdAndDocKey(userId, docKey).orElse(null);
            return row != null ? objectMapper.readTree(row.getPayloadJson()) : null;
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Intervals embeds the athlete's email in activity `external_id`
     * (e.g. "user@example.com_123456.fit") and possibly elsewhere. The mirror
     * stores payloads for local serving only — personal identifiers are
     * masked before persisting so the DB never retains them.
     */
    private static final java.util.regex.Pattern EMAIL_PATTERN =
            java.util.regex.Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");

    private String sanitizeJsonString(String json) {
        try {
            JsonNode node = objectMapper.readTree(json);
            sanitizePayloadPii(node);
            return objectMapper.writeValueAsString(node);
        } catch (Exception e) {
            return json;
        }
    }

    private void sanitizePayloadPii(com.fasterxml.jackson.databind.JsonNode node) {
        if (node instanceof com.fasterxml.jackson.databind.node.ObjectNode obj) {
            var fields = obj.fields();
            while (fields.hasNext()) {
                var e = fields.next();
                JsonNode v = e.getValue();
                if (v.isTextual()) {
                    var m = EMAIL_PATTERN.matcher(v.asText());
                    if (m.find()) obj.put(e.getKey(), m.replaceAll("[redacted-email]"));
                } else {
                    sanitizePayloadPii(v);
                }
            }
        } else if (node instanceof com.fasterxml.jackson.databind.node.ArrayNode arr) {
            for (int i = 0; i < arr.size(); i++) {
                JsonNode v = arr.get(i);
                if (v.isTextual()) {
                    var m = EMAIL_PATTERN.matcher(v.asText());
                    if (m.find()) arr.set(i, com.fasterxml.jackson.databind.node.TextNode.valueOf(
                            m.replaceAll("[redacted-email]")));
                } else {
                    sanitizePayloadPii(v);
                }
            }
        }
    }

    /** Extract the served fields into real columns at persist time. */
    private void projectWellnessFields(com.sgen.entity.IntervalsWellness row, JsonNode w) {
        try {
            row.setCtl(num(w, "ctl")); row.setAtl(num(w, "atl")); row.setTsb(num(w, "tsb"));
            row.setRampRate(num(w, "rampRate")); row.setHrv(num(w, "hrv"));
            row.setRestingHr(intNum(w, "restingHR"));
            row.setSleepSecs(intNum(w, "sleepSecs")); row.setSleepScore(num(w, "sleepScore"));
            row.setWeightKg(num(w, "weight")); row.setSpO2(num(w, "spO2"));
            row.setReadiness(num(w, "readiness")); row.setFatigue(num(w, "fatigue"));
            row.setMood(num(w, "mood")); row.setSoreness(num(w, "soreness"));
            row.setStress(num(w, "stress"));
            row.setProjected(true);
        } catch (Exception e) {
            log.debug("Wellness projection failed for {}: {}", row.getWellnessDate(), e.getMessage());
        }
    }

    /** Build the served map straight from columns — no JSON parsing. */
    private java.util.Map<String, Object> projectedWellnessMap(com.sgen.entity.IntervalsWellness r) {
        var m = new java.util.HashMap<String, Object>();
        m.put("id", r.getWellnessDate().toString());
        if (r.getCtl() != null) m.put("ctl", r.getCtl());
        if (r.getAtl() != null) m.put("atl", r.getAtl());
        if (r.getTsb() != null) m.put("tsb", r.getTsb());
        if (r.getRampRate() != null) m.put("rampRate", r.getRampRate());
        if (r.getHrv() != null) m.put("hrv", r.getHrv());
        if (r.getRestingHr() != null) m.put("restingHR", r.getRestingHr());
        if (r.getSleepSecs() != null) m.put("sleepSecs", r.getSleepSecs());
        if (r.getSleepScore() != null) m.put("sleepScore", r.getSleepScore());
        if (r.getWeightKg() != null) m.put("weight", r.getWeightKg());
        if (r.getSpO2() != null) m.put("spO2", r.getSpO2());
        if (r.getReadiness() != null) m.put("readiness", r.getReadiness());
        if (r.getFatigue() != null) m.put("fatigue", r.getFatigue());
        if (r.getMood() != null) m.put("mood", r.getMood());
        if (r.getSoreness() != null) m.put("soreness", r.getSoreness());
        if (r.getStress() != null) m.put("stress", r.getStress());
        return m;
    }

    private Double num(JsonNode n, String k) {
        return n.hasNonNull(k) && n.get(k).isNumber() ? n.get(k).asDouble() : null;
    }

    private Integer intNum(JsonNode n, String k) {
        return n.hasNonNull(k) && n.get(k).isNumber() ? n.get(k).asInt() : null;
    }
}
