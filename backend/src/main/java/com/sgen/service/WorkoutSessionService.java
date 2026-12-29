package com.sgen.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.sgen.entity.PairedDevice;
import com.sgen.repository.PairedDeviceRepository;
import com.sgen.service.garmin.FitnessModelService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;

/**
 * Workout Mode backend: paired-device persistence and session upload.
 * Sessions arrive as 1 Hz sample arrays from the browser ride engine;
 * they are encoded as TCX and uploaded to Intervals.icu, where they
 * land in the activity mirror like any other activity.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class WorkoutSessionService {

    private final PairedDeviceRepository pairedDeviceRepository;
    private final IntervalsActivityOpsService activityOpsService;
    private final FitnessModelService fitnessModelService;
    private final com.sgen.service.garmin.IntervalsMirrorService mirrorService;
    private final com.sgen.service.garmin.GarminClientFactory garminClientFactory;

    private static final DateTimeFormatter TCX_TIME =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss'Z'").withZone(ZoneOffset.UTC);

    // ── Paired devices ────────────────────────────────────────────

    public List<PairedDevice> listDevices(Long userId) {
        return pairedDeviceRepository.findByUserIdOrderByAddedAtAsc(userId);
    }

    @Transactional
    public PairedDevice remember(Long userId, JsonNode body) {
        String address = body.path("address").asText("");
        if (address.isBlank()) throw new IllegalArgumentException("address required");
        var row = pairedDeviceRepository.findByUserIdAndAddress(userId, address)
                .orElseGet(() -> PairedDevice.builder()
                        .userId(userId).address(address)
                        .addedAt(java.time.LocalDateTime.now()).build());
        row.setName(body.path("name").asText(row.getName()));
        row.setRole(body.path("role").asText(row.getRole()));
        row.setTransport(body.path("transport").asText(row.getTransport()));
        if (body.has("services")) row.setServicesJson(body.get("services").toString());
        return pairedDeviceRepository.save(row);
    }

    @Transactional
    public void forget(Long userId, String address) {
        pairedDeviceRepository.deleteByUserIdAndAddress(userId, address);
    }

    // ── Session upload ────────────────────────────────────────────

    /**
     * Encode the session as TCX and push it to Intervals.icu — the
     * activity lands in the mirror like any other uploaded file, so
     * Workout Mode never maintains a parallel local activity store.
     */
    public JsonNode uploadSession(Long userId, String username, JsonNode body) {
        if (!body.path("samples").isArray() || body.path("samples").isEmpty()) {
            throw new IllegalArgumentException("No ride data recorded — nothing to upload");
        }
        byte[] tcx = buildTcx(body);
        String name = body.path("name").asText("SGEN Workout");
        String description = body.path("description").asText("");
        String filename = "sgen-workout-" + Instant.now().getEpochSecond() + ".tcx";
        JsonNode uploaded = activityOpsService.uploadActivity(
                username, tcx, filename, name, description.isBlank() ? null : description);

        // Rider-entered fields (name/description/RPE/Feel) ride along
        // on a follow-up update — the multipart upload only takes
        // name/description query params.
        if (uploaded != null) {
            String activityId = uploaded.path("id").asText("");
            java.util.Map<String, Object> updates = new java.util.HashMap<>();
            updates.put("name", name);
            updates.put("description", description);
            if (body.hasNonNull("rpe")) updates.put("icu_rpe", body.path("rpe").asInt());
            if (body.hasNonNull("feel")) updates.put("feel", body.path("feel").asInt());
            if (!activityId.isBlank()) {
                try { activityOpsService.updateActivity(username, activityId, updates); } catch (Exception e) {
                    log.warn("Post-upload activity update for {} failed: {}", activityId, e.getMessage());
                }
                // Write the workout timeline as activity intervals —
                // this is what makes Intervals render the per-interval
                // bar chart. Clip segments to what was actually ridden.
                try {
                    writeIntervals(userId, username, activityId, body);
                } catch (Exception e) {
                    log.warn("Interval write for {} failed: {}", activityId, e.getMessage());
                }
            }
        }

        // Persist into the mirror immediately when Garmin-connected —
        // uploadActivity already does this, but the top-up path also
        // needs the streams so hydrate now while the id is known.
        if (garminClientFactory.isConnected(userId) && uploaded != null) {
            try {
                mirrorService.saveActivity(userId, uploaded);
            } catch (Exception e) {
                log.warn("Uploaded activity {} not persisted to mirror — backfill will heal it: {}",
                        uploaded.path("id").asText("?"), e.getMessage());
            }
            fitnessModelService.markForRecompute(userId);
        }
        return uploaded;
    }

    /**
     * Push the workout's segment structure onto the uploaded activity
     * as icu_intervals. Intervals treats start_index as inclusive and
     * end_index as EXCLUSIVE — [start,end) maps 1:1 to sample secs
     * (1 sample/sec), so a segment [startSec,endSec) sends endSec as
     * end_index, clipped to the recording length. Only WORK segments
     * are sent: Intervals normalizes every explicit interval to WORK
     * and auto-fills uncovered ranges with RECOVERY rows.
     */
    private void writeIntervals(Long userId, String username, String activityId, JsonNode body) {
        // The samples' sec values are workout-clock seconds, which can
        // skip ahead (skipSegment) or diverge from array position —
        // map segment boundaries to real stream indexes by looking the
        // second up, never by assuming sec == index.
        java.util.List<Integer> secs = new java.util.ArrayList<>(body.path("samples").size());
        for (JsonNode s : body.path("samples")) secs.add(s.path("sec").asInt());
        if (secs.isEmpty() || !body.path("segments").isArray()) return;

        List<java.util.Map<String, Object>> intervals = new java.util.ArrayList<>();
        int scanFrom = 0;
        for (JsonNode seg : body.path("segments")) {
            if ("RECOVERY".equals(seg.path("type").asText(""))) continue;
            int sIdx = firstIndexAtOrAfter(secs, seg.path("startSec").asInt(0), scanFrom);
            int eIdx = firstIndexAtOrAfter(secs, seg.path("endSec").asInt(0),
                    sIdx < 0 ? scanFrom : sIdx);
            if (sIdx < 0) break;                       // starts past the recording
            if (eIdx < 0) eIdx = secs.size();          // ran to the last sample
            if (eIdx <= sIdx) continue;                // skipped segment — never ridden
            scanFrom = eIdx;
            java.util.Map<String, Object> iv = new java.util.HashMap<>();
            iv.put("start_index", sIdx);
            iv.put("end_index", eIdx);
            iv.put("type", "WORK");
            // No label upstream — a labeled row renders the label text in
            // the Intervals interval table instead of "Work".
            intervals.add(iv);
        }
        if (!intervals.isEmpty()) {
            activityOpsService.updateActivityIntervals(username, activityId, intervals, null);
            return;
        }
        // All-easy ride — nothing to write upstream (Intervals shows
        // its own single recovery row anyway), but mirror the timeline
        // locally so the SGEN calendar renders the segment breakdown.
        mirrorEasyRide(userId, activityId, body, secs);
    }

    /**
     * First array position whose sample sec is >= the given workout
     * second, scanning forward from a previous match (secs ascend).
     * -1 when every remaining sample predates the second.
     */
    private static int firstIndexAtOrAfter(java.util.List<Integer> secs, int sec, int from) {
        for (int i = Math.max(0, from); i < secs.size(); i++) {
            if (secs.get(i) >= sec) return i;
        }
        return -1;
    }

    /** Build RECOVERY interval rows (one per ridden segment, with avg
     *  stats folded in from the samples) into the local mirror. */
    private void mirrorEasyRide(Long userId, String activityId, JsonNode body,
                                java.util.List<Integer> secs) {
        if (!garminClientFactory.isConnected(userId)) return;
        try {
            var ints = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.arrayNode();
            int scanFrom = 0;
            for (JsonNode seg : body.path("segments")) {
                int sSec = seg.path("startSec").asInt(0);
                int eSec = seg.path("endSec").asInt(0);
                int sIdx = firstIndexAtOrAfter(secs, sSec, scanFrom);
                int eIdx = firstIndexAtOrAfter(secs, eSec, sIdx < 0 ? scanFrom : sIdx);
                if (sIdx < 0) break;
                if (eIdx < 0) eIdx = secs.size();
                if (eIdx <= sIdx) continue;
                scanFrom = eIdx;
                int n = 0, hrN = 0;
                double wSum = 0, wMax = 0, hrSum = 0;
                for (JsonNode s : body.path("samples")) {
                    int sec = s.path("sec").asInt();
                    if (sec < sSec || sec >= eSec) continue;
                    double w = s.path("power").asDouble(0);
                    if (w > 0) { wSum += w; wMax = Math.max(wMax, w); n++; }
                    int hr = s.path("hr").asInt(0);
                    if (hr > 0) { hrSum += hr; hrN++; }
                }
                var o = ints.addObject();
                o.put("start_index", sIdx);
                o.put("end_index", eIdx);
                o.put("type", "RECOVERY");
                String label = seg.path("label").asText("");
                if (!label.isBlank()) o.put("label", label);
                o.put("moving_time", eIdx - sIdx);
                o.put("elapsed_time", eIdx - sIdx);
                if (n > 0) {
                    o.put("average_watts", Math.round(wSum / n));
                    o.put("max_watts", Math.round(wMax));
                }
                if (hrN > 0) o.put("average_heartrate", Math.round(hrSum / hrN));
            }
            if (ints.size() > 0) mirrorService.saveStreams(userId, activityId, null, ints);
        } catch (Exception e) {
            log.debug("Mirror easy-ride intervals for {} failed: {}", activityId, e.getMessage());
        }
    }

    // ── TCX encoder ───────────────────────────────────────────────

    /**
     * Training Center XML: 1 Hz trackpoints carrying time, watts,
     * cadence and HR — split into one <Lap> per workout segment when
     * the timeline is provided, so Intervals renders the interval
     * breakdown (per-interval bars) instead of a single flat lap.
     */
    private byte[] buildTcx(JsonNode body) {
        String name = escape(body.path("name").asText("SGEN Workout"));
        Instant start = Instant.parse(body.path("startedAt").asText(Instant.now().toString()));
        var sb = new StringBuilder(64 * 1024);
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
          .append("<TrainingCenterDatabase xmlns=\"http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2\" ")
          .append("xmlns:tp=\"http://www.garmin.com/xmlschemas/ActivityExtension/v2\">\n")
          .append(" <Activities><Activity Sport=\"Biking\">\n")
          .append("  <Id>").append(TCX_TIME.format(start)).append("</Id>\n");

        // Cumulative distance per sample — Intervals needs an actual
        // distance stream; tp:Speed alone leaves Distance blank.
        var distances = new java.util.ArrayList<Double>();
        {
            double cum = 0;
            int prev = -1;
            for (JsonNode s : body.path("samples")) {
                int sec = s.path("sec").asInt();
                if (prev >= 0) cum += (s.path("speed").asDouble(0) / 3.6) * Math.max(0, sec - prev);
                prev = sec;
                distances.add(cum);
            }
        }

        List<JsonNode> segments = new java.util.ArrayList<>();
        body.path("segments").forEach(segments::add);
        if (segments.isEmpty()) {
            // No timeline — one lap covering the whole recording.
            int lastSec = 0;
            for (JsonNode s : body.path("samples")) lastSec = Math.max(lastSec, s.path("sec").asInt());
            writeLap(sb, body, start, 0, Math.max(lastSec + 1, body.path("movingTimeSec").asInt(0)), null, distances);
        } else {
            boolean wroteAny = false;
            for (JsonNode seg : segments) {
                wroteAny |= writeLap(sb, body, start,
                        seg.path("startSec").asInt(0), seg.path("endSec").asInt(0),
                        seg.path("label").asText(null), distances);
            }
            // Every segment lap skipped (e.g. samples fall outside the
            // timeline) — Intervals rejects a TCX with zero laps, so
            // fall back to one lap covering the recording.
            if (!wroteAny) {
                int lastSec = 0;
                for (JsonNode s : body.path("samples")) lastSec = Math.max(lastSec, s.path("sec").asInt());
                writeLap(sb, body, start, 0, lastSec + 1, null, distances);
            }
        }

        sb.append(" </Activity></Activities>\n")
          .append(" <Author xsi:type=\"Application_t\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\">")
          .append("<Name>").append(name).append("</Name>")
          .append("<Build><Version><VersionMajor>1</VersionMajor><VersionMinor>0</VersionMinor></Version></Build>")
          .append("<LangID>en</LangID><PartNumber>SGEN-WM</PartNumber></Author>\n")
          .append("</TrainingCenterDatabase>\n");
        return sb.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
    }

    /** One TCX lap covering samples with sec in [startSec, endSec).
     *  Returns false when no samples fall in range — empty laps confuse
     *  some parsers and an all-empty document 422s upstream. */
    private boolean writeLap(StringBuilder sb, JsonNode body, Instant start,
                          int startSec, int endSec, String label,
                          java.util.List<Double> distances) {
        boolean hasSamples = false;
        for (JsonNode s : body.path("samples")) {
            int sec = s.path("sec").asInt();
            if (sec >= startSec && sec < endSec) { hasSamples = true; break; }
        }
        if (!hasSamples) return false;

        sb.append("  <Lap StartTime=\"").append(TCX_TIME.format(start.plusSeconds(startSec))).append("\">\n")
          .append("   <TotalTimeSeconds>").append(endSec - startSec).append("</TotalTimeSeconds>\n")
          .append("   <TriggerMethod>Manual</TriggerMethod>\n");
        if (label != null && !label.isBlank()) {
            sb.append("   <Notes>").append(escape(label)).append("</Notes>\n");
        }
        sb.append("   <Track>\n");

        int si = 0;
        for (JsonNode s : body.path("samples")) {
            int sIdx = si++;
            int sec = s.path("sec").asInt();
            if (sec < startSec || sec >= endSec) continue;
            double power = s.path("power").asDouble(0);
            double cad = s.path("cadence").asDouble(0);
            int hr = s.path("hr").asInt(0);
            double speedKmh = s.path("speed").asDouble(0);

            sb.append("    <Trackpoint>\n")
              .append("     <Time>").append(TCX_TIME.format(start.plusSeconds(sec))).append("</Time>\n")
              .append("     <DistanceMeters>").append(String.format(java.util.Locale.ROOT, "%.1f", distances.get(sIdx))).append("</DistanceMeters>\n");
            if (hr > 0) sb.append("     <HeartRateBpm><Value>").append(hr).append("</Value></HeartRateBpm>\n");
            if (cad > 0) sb.append("     <Cadence>").append(Math.round(cad)).append("</Cadence>\n");
            sb.append("     <Extensions><tp:TPX>\n")
              .append("      <tp:Watts>").append(Math.round(power)).append("</tp:Watts>\n")
              .append("      <tp:Speed>").append(String.format(java.util.Locale.ROOT, "%.3f", speedKmh / 3.6)).append("</tp:Speed>\n")
              .append("     </tp:TPX></Extensions>\n")
              .append("    </Trackpoint>\n");
        }

        sb.append("   </Track>\n")
          .append("  </Lap>\n");
        return true;
    }

    private static String escape(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
