package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Keyed mirror documents (gear, sport settings, one-time markers like
 * "activities-seeded") — small JsonNode blobs with a freshness timestamp.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class IntervalsDocStore {

    private final com.sgen.repository.IntervalsDocumentRepository documentRepository;
    private final MirrorPayloads payloads;
    private final ObjectMapper objectMapper;

    /** Persist a mirrored document. */
    public void saveDoc(Long userId, String docKey, JsonNode doc) {
        if (doc == null || docKey == null) return;
        try {
            var row = documentRepository.findByUserIdAndDocKey(userId, docKey)
                    .orElseGet(() -> com.sgen.entity.IntervalsDocument.builder()
                            .userId(userId).docKey(docKey).build());
            payloads.sanitizePayloadPii(doc);
            row.setPayloadJson(objectMapper.writeValueAsString(doc));
            documentRepository.save(row);
        } catch (Exception e) {
            log.warn("Mirror persist doc {} failed: {}", docKey, e.getMessage());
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
}
