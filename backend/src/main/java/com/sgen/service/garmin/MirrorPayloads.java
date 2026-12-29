package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Payload hygiene shared by every mirror writer: email masking (the
 * mirror stores payloads for local serving only — personal identifiers
 * never reach the DB) and the shallow merge that keeps stripped
 * upstream shells from wiping stored fields.
 */
@Component
@RequiredArgsConstructor
public class MirrorPayloads {

    private final ObjectMapper objectMapper;

    private static final java.util.regex.Pattern EMAIL_PATTERN =
            java.util.regex.Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");

    /** Parse, mask and re-serialize — falls back to the input when unparsable. */
    public String sanitizeJsonString(String json) {
        try {
            JsonNode node = objectMapper.readTree(json);
            sanitizePayloadPii(node);
            return objectMapper.writeValueAsString(node);
        } catch (Exception e) {
            return json;
        }
    }

    /** Recursively mask email addresses in place. */
    public void sanitizePayloadPii(JsonNode node) {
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

    /**
     * Shallow-merge an update object into the stored payload JSON — stored
     * fields survive when the incoming payload omits them (stripped shells).
     * Returns the merged object; creates a new object when nothing is stored.
     */
    public ObjectNode mergeJson(String storedPayload, JsonNode update) throws Exception {
        if (!update.isObject()) {
            return objectMapper.valueToTree(update);
        }
        ObjectNode merged = storedPayload != null
                ? (ObjectNode) objectMapper.readTree(storedPayload)
                : objectMapper.createObjectNode();
        merged.setAll((ObjectNode) update);
        return merged;
    }

    public static Double num(JsonNode n, String k) {
        return n.hasNonNull(k) && n.get(k).isNumber() ? n.get(k).asDouble() : null;
    }

    public static Integer intNum(JsonNode n, String k) {
        return n.hasNonNull(k) && n.get(k).isNumber() ? n.get(k).asInt() : null;
    }
}
