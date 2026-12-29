package com.sgen.util;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * Builds the map payload ({latlngs: ...}) from a latlng stream — same shape
 * the Intervals /map endpoint returns. Handles both storage formats (pairs
 * [[lat,lng],...] and flat [lat,lng,lat,lng,...]) and only claims a map
 * when at least two valid points exist, since indoor sessions store
 * all-null samples and would otherwise render an empty map box.
 */
public final class LatlngMapPayload {

    private LatlngMapPayload() {}

    public static ObjectNode build(ObjectMapper objectMapper, JsonNode streams) {
        ObjectNode map = objectMapper.createObjectNode();
        if (streams == null || !(streams.get("latlng") instanceof ArrayNode ll) || ll.size() < 2) return map;

        // Detect format from the first non-null element: an array means
        // pairs [[lat,lng],...], a number means flat [lat,lng,lat,lng,...].
        boolean flat = false;
        for (JsonNode el : ll) {
            if (el != null && el.isArray()) { flat = false; break; }
            if (el != null && el.isNumber()) { flat = true; break; }
        }
        if (flat) {
            ArrayNode out = objectMapper.createArrayNode();
            int valid = 0;
            for (int i = 0; i + 1 < ll.size(); i += 2) {
                JsonNode lat = ll.get(i), lng = ll.get(i + 1);
                if (lat != null && lat.isNumber() && lng != null && lng.isNumber()) {
                    out.addArray().add(lat.asDouble()).add(lng.asDouble());
                    valid++;
                } else {
                    out.addNull();
                }
            }
            if (valid >= 2) map.set("latlngs", out);
            return map;
        }

        int valid = 0;
        for (JsonNode p : ll) {
            if (p != null && p.isArray() && p.size() >= 2
                    && p.get(0).isNumber() && p.get(1).isNumber()) valid++;
        }
        if (valid >= 2) map.set("latlngs", ll);
        return map;
    }
}
