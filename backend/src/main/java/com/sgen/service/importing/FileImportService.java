package com.sgen.service.importing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sgen.entity.GarminActivity;
import com.sgen.entity.GarminActivityInterval;
import com.sgen.entity.GarminActivityStreams;
import com.sgen.repository.GarminActivityIntervalRepository;
import com.sgen.repository.GarminActivityRepository;
import com.sgen.repository.GarminActivityStreamsRepository;
import com.sgen.repository.IntervalsActivityRepository;
import com.sgen.service.IntervalsActivityOpsService;
import com.sgen.service.garmin.*;
import com.sgen.util.StreamWindows;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;

/**
 * Imports user-supplied activity files (FIT/TCX/GPX, plain or inside
 * zip/gzip exports from Strava or Garmin Connect) into the local Garmin
 * activity tables — the same shape the Garmin push flow produces, so
 * every downstream feature (intervals, curves, fitness model, merge with
 * the Intervals copy) works identically. The original file bytes are
 * then uploaded to Intervals.icu best-effort, and the upstream id is
 * linked exactly like GarminFileService does for push files.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class FileImportService {

    private final GarminActivityRepository activityRepository;
    private final GarminActivityStreamsRepository streamsRepository;
    private final IntervalsActivityRepository mirrorRepository;
    private final GarminActivityIntervalRepository intervalRepository;
    private final TrainingLoadCalculator trainingLoadCalculator;
    private final IntervalDetectionService intervalDetectionService;
    private final FitnessModelService fitnessModelService;
    private final IntervalsActivityOpsService activityOpsService;
    private final ObjectMapper objectMapper;

    public record FileOutcome(String filename, String status, String detail) {
        public static FileOutcome imported(String filename, String name) {
            return new FileOutcome(filename, "imported", name);
        }
        public static FileOutcome duplicate(String filename) {
            return new FileOutcome(filename, "duplicate", "Already in your activity history");
        }
        public static FileOutcome failed(String filename, String reason) {
            return new FileOutcome(filename, "failed", reason);
        }
        public static FileOutcome skipped(String filename, String reason) {
            return new FileOutcome(filename, "skipped", reason);
        }
    }

    public record ImportReport(int imported, int duplicates, int failed, int skipped,
                               List<FileOutcome> files) {}

    /** What the post-commit upstream upload needs — carried out of the
     *  transaction so slow rate-limited HTTP never holds it open. */
    public record PendingUpload(Long garminActivityDbId, String filename, byte[] originalBytes) {}

    public record ImportResult(FileOutcome outcome, PendingUpload upload) {}

    /**
     * Persist one parsed activity locally — the transaction ends here.
     * The caller uploads the original bytes upstream afterwards via
     * {@link #uploadUpstream}; its failure never fails the import.
     */
    @Transactional
    public ImportResult importOne(Long userId, String filename, byte[] originalBytes) {
        ActivityFileFormat format = ActivityFileFormat.detect(filename, originalBytes);
        if (format == null) {
            return new ImportResult(FileOutcome.skipped(filename, "Not a recognized activity file (fit/tcx/gpx)"), null);
        }
        ParsedActivity parsed;
        try {
            parsed = format.parse(originalBytes);
        } catch (IllegalArgumentException e) {
            return new ImportResult(FileOutcome.failed(filename, e.getMessage()), null);
        }
        if (parsed.startTimeSeconds == null) {
            return new ImportResult(FileOutcome.failed(filename, "No start time found in file"), null);
        }

        if (isDuplicate(userId, parsed)) {
            return new ImportResult(FileOutcome.duplicate(filename), null);
        }

        GarminActivity act = persist(userId, parsed, originalBytes);
        return new ImportResult(FileOutcome.imported(filename, act.getName()),
                new PendingUpload(act.getId(), filename, originalBytes));
    }

    /**
     * Same session already stored — in either activity table. Garmin rows
     * carry the UTC epoch, so they compare exactly; mirror rows only have
     * the local wall time, so the file's epoch is shifted by the user's
     * own timezone offset before comparing. A wrong offset guess only
     * misses the match — no existing data is affected — while a false
     * positive would silently drop a file the user actually wanted.
     */
    private boolean isDuplicate(Long userId, ParsedActivity parsed) {
        long epoch = parsed.startTimeSeconds;
        if (!activityRepository.findByUserIdAndStartTimeBetween(userId, epoch - 180, epoch + 180).isEmpty()) {
            return true;
        }
        LocalDateTime localStart = localWallTime(epoch, userOffsetSeconds(userId, epoch));
        return !mirrorRepository
                .findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalDesc(
                        userId, localStart.minusMinutes(3), localStart.plusMinutes(3))
                .isEmpty();
    }

    /**
     * Best available guess at the user's timezone: the offset of their
     * most recent Garmin activity, falling back to the server zone (the
     * deployment is self-hosted at the athlete's home).
     */
    private int userOffsetSeconds(Long userId, long epoch) {
        Integer offset = activityRepository
                .findTop1ByUserIdAndStartTimeOffsetIsNotNullOrderByStartTimeDesc(userId)
                .map(GarminActivity::getStartTimeOffset)
                .orElse(null);
        if (offset != null) return offset;
        return java.time.ZoneId.systemDefault().getRules()
                .getOffset(java.time.Instant.ofEpochSecond(epoch)).getTotalSeconds();
    }

    private static LocalDateTime localWallTime(long epochSeconds, int offsetSeconds) {
        return LocalDateTime.ofEpochSecond(epochSeconds + offsetSeconds, 0, ZoneOffset.UTC);
    }

    private GarminActivity persist(Long userId, ParsedActivity parsed, byte[] originalBytes) {
        String summaryId = "import_" + contentHash(originalBytes);
        GarminActivity act = activityRepository.findBySummaryId(summaryId)
                .orElseGet(() -> GarminActivity.builder().userId(userId).source("IMPORT").build());
        act.setSummaryId(summaryId);
        act.setName(parsed.name != null ? parsed.name : defaultName(parsed));
        act.setActivityType(parsed.sportToken != null ? parsed.sportToken.toUpperCase() : "OTHER");
        act.setSportType(normalizeSportType(parsed.sportToken));
        act.setStartTime(parsed.startTimeSeconds);
        // Store the local wall time like push rows do — calendar placement,
        // day grouping and the mirror dedupe all read start_date_local.
        int offset = userOffsetSeconds(userId, parsed.startTimeSeconds);
        act.setStartTimeOffset(offset);
        act.setStartDateLocal(localWallTime(parsed.startTimeSeconds, offset));
        act.setDurationS(parsed.durationSeconds);
        act.setMovingTimeS(parsed.durationSeconds);
        act.setDistanceM(parsed.distanceMeters);
        act.setCalories(parsed.calories);
        act.setAvgHr(parsed.avgHr);
        act.setMaxHr(parsed.maxHr);
        act.setAvgPower(parsed.avgPower);
        act.setNormPower(parsed.normPower);
        act.setMaxPower(parsed.maxPower);
        act.setAvgSpeed(parsed.avgSpeed);
        act.setAvgCadence(parsed.avgCadence);
        act.setElevationGain(parsed.elevationGain);
        act.setElevationLoss(parsed.elevationLoss);
        activityRepository.save(act);

        if (parsed.hasSamples()) {
            ObjectNode streams = buildStreams(parsed);
            GpsTrackTrimmer.trimNormalized(streams, act.getActivityType());
            GarminActivityStreams entity = streamsRepository.findById(act.getId())
                    .orElseGet(() -> {
                        GarminActivityStreams s = new GarminActivityStreams();
                        s.setActivityId(act.getId());
                        return s;
                    });
            try {
                entity.setStreamsJson(objectMapper.writeValueAsString(streams));
                entity.setSampleCount(parsed.time.size());
                streamsRepository.save(entity);
            } catch (Exception e) {
                log.warn("Could not serialize streams for import {}: {}", summaryId, e.getMessage());
            }

            persistIntervals(act, parsed, streams);
            if (!Boolean.TRUE.equals(act.getLoadOverridden())) {
                Double load = trainingLoadCalculator.compute(act, streams,
                        act.getSportType());
                if (load != null) act.setTrainingLoad(load);
                activityRepository.save(act);
            }
        } else if (!Boolean.TRUE.equals(act.getLoadOverridden())) {
            Double load = trainingLoadCalculator.compute(act, null, act.getSportType());
            if (load != null) act.setTrainingLoad(load);
            activityRepository.save(act);
        }
        return act;
    }

    /** Lap boundaries become LAP intervals; lap-less files get the same
     *  auto-detection the Garmin push flow uses. */
    private void persistIntervals(GarminActivity act, ParsedActivity parsed, ObjectNode streams) {
        intervalRepository.deleteByActivityId(act.getId());
        ArrayNode time = (ArrayNode) streams.get("time");
        ArrayNode watts = (ArrayNode) streams.get("watts");
        ArrayNode hr = (ArrayNode) streams.get("heartrate");

        if (parsed.lapStartTimes.isEmpty()) {
            List<GarminActivityInterval> detected = intervalDetectionService.detect(
                    act.getId(), act.getUserId(), act.getSportType(), streams);
            detected.forEach(intervalRepository::save);
            return;
        }

        List<Long> boundaries = new ArrayList<>();
        boundaries.add(parsed.startTimeSeconds);
        boundaries.addAll(parsed.lapStartTimes);
        long actEnd = parsed.startTimeSeconds + (parsed.durationSeconds != null ? parsed.durationSeconds : 0);
        for (int i = 0; i < boundaries.size(); i++) {
            long lapStart = boundaries.get(i);
            long lapEnd = i + 1 < boundaries.size() ? boundaries.get(i + 1) : actEnd;
            int startIdx = findStreamIndex(time, lapStart - parsed.startTimeSeconds);
            int endIdx = findStreamIndex(time, lapEnd - parsed.startTimeSeconds);
            if (endIdx <= startIdx) continue;
            intervalRepository.save(GarminActivityInterval.builder()
                    .activityId(act.getId()).stepOrder(i)
                    .startIndex(startIdx).endIndex(endIdx)
                    .durationS((int) (lapEnd - lapStart))
                    .type("LAP")
                    .avgWatts(avgInRange(watts, startIdx, endIdx))
                    .avgHr(avgInRange(hr, startIdx, endIdx))
                    .startHr(StreamWindows.positiveSampleAt(hr, startIdx))
                    .endHr(StreamWindows.positiveSampleAt(hr, endIdx - 1))
                    .build());
        }
    }

    /** Same normalized shape GarminActivityMapper.buildStreams produces —
     *  every downstream consumer (curves, trimming, interval math) expects it. */
    private ObjectNode buildStreams(ParsedActivity parsed) {
        ObjectNode out = objectMapper.createObjectNode();
        ArrayNode time = out.putArray("time");
        ArrayNode watts = out.putArray("watts");
        ArrayNode hr = out.putArray("heartrate");
        ArrayNode velocity = out.putArray("velocity_smooth");
        ArrayNode distance = out.putArray("distance");
        ArrayNode latlng = out.putArray("latlng");
        ArrayNode altitude = out.putArray("altitude");
        ArrayNode cadence = out.putArray("cadence");

        for (int i = 0; i < parsed.time.size(); i++) {
            time.add(parsed.time.get(i));
            watts.add(parsed.watts.get(i));
            hr.add(parsed.heartrate.get(i));
            velocity.add(parsed.velocity.get(i));
            distance.add(parsed.distance.get(i));
            double[] pair = parsed.latlng.get(i);
            if (pair == null) {
                latlng.addNull();
            } else {
                ArrayNode p = latlng.addArray();
                p.add(pair[0]);
                p.add(pair[1]);
            }
            altitude.add(parsed.altitude.get(i));
            cadence.add(parsed.cadence.get(i));
        }
        return out;
    }

    /** Best-effort upstream upload of the original file — the exact bytes
     *  the user exported, so Intervals parses it with full fidelity. Runs
     *  outside the import transaction; only the link write hits the DB. */
    public void uploadUpstream(String username, PendingUpload pending) {
        try {
            String cleanName = pending.filename() != null && !pending.filename().isBlank()
                    ? pending.filename() : "import.fit";
            JsonNode uploaded = activityOpsService.uploadActivity(username, pending.originalBytes(), cleanName, null, null);
            String upstreamId = uploaded != null ? uploaded.path("id").asText(null) : null;
            if (upstreamId != null && !upstreamId.isBlank()) {
                activityRepository.findById(pending.garminActivityDbId()).ifPresent(act -> {
                    act.setIntervalsActivityId(upstreamId);
                    activityRepository.save(act);
                });
            }
        } catch (Exception e) {
            log.info("Upstream upload of {} postponed/failed: {}", pending.filename(), e.getMessage());
        }
    }

    /** Feed the fitness model once per batch — the caller invokes this
     *  after the last file rather than paying a rebuild per activity. */
    public void rebuildLoads(Long userId) {
        fitnessModelService.rebuildGarminLoads(userId);
    }

    private static String normalizeSportType(String sportToken) {
        return GarminSportTypes.normalize(sportToken);
    }

    private static String defaultName(ParsedActivity parsed) {
        String sport = normalizeSportType(parsed.sportToken);
        return switch (sport) {
            case "run" -> "Running";
            case "ride" -> "Cycling";
            case "swim" -> "Swimming";
            case "walk" -> "Walking";
            case "strength" -> "Strength";
            default -> "Imported activity";
        };
    }

    /** Stable dedupe key: identical file bytes always map to the same row. */
    static String contentHash(byte[] bytes) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(bytes)).substring(0, 32);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private int findStreamIndex(ArrayNode time, double target) {
        if (time == null) return 0;
        int lo = 0, hi = time.size() - 1;
        while (lo < hi) {
            int mid = (lo + hi) / 2;
            if (time.get(mid).asDouble(0) < target) lo = mid + 1; else hi = mid;
        }
        return lo;
    }

    private Double avgInRange(ArrayNode arr, int from, int to) {
        if (arr == null) return null;
        double sum = 0;
        int n = 0;
        for (int i = from; i < Math.min(to, arr.size()); i++) {
            double v = arr.get(i).asDouble(0);
            if (v > 0) { sum += v; n++; }
        }
        return n > 0 ? sum / n : null;
    }
}
