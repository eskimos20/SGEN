package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sgen.entity.IntervalsEvent;
import com.sgen.repository.IntervalsEventRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Event rows of the mirror. Upstream copies of locally created events
 * (linked via {@code sgen_intervals_id} in the local payload) merge into
 * the local-master row instead of creating a second row keyed by the
 * upstream id — without this the calendar would show every locally
 * created event twice.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class IntervalsEventMirror {

    private final IntervalsEventRepository eventRepository;
    private final MirrorPayloads payloads;
    private final ObjectMapper objectMapper;

    /** Persist every event in an Intervals events array. */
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
                payloads.sanitizePayloadPii(ev);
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
            payloads.sanitizePayloadPii(local);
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
}
