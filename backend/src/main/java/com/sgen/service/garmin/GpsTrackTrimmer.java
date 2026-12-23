package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.NullNode;

/**
 * Removes the first and last portion of GPS tracks before they are stored or
 * served. The exact start/end location (typically the user's home) is the
 * strongest identifier in a track, while the middle of the route stays useful
 * for the map. Points are nulled rather than removed so stream indices stay
 * aligned with the parallel time/power/HR arrays.
 *
 * Trim window: 10% of the activity duration at each end, clamped to
 * [30s, 300s]. For payloads without a time axis (map endpoint), the same
 * fraction is applied to the point count (GPS samples are ~1 Hz).
 */
public final class GpsTrackTrimmer {

    private static final double TRIM_FRACTION = 0.10;
    private static final double MIN_TRIM_S = 30.0;
    private static final double MAX_TRIM_S = 300.0;
    private static final int MAX_TRIM_POINTS = 300;

    private GpsTrackTrimmer() {}

    /** Virtual-world positions carry no real-world privacy risk. Accepts both
     *  Intervals types (VirtualRide) and Garmin enums (VIRTUAL_RIDE). */
    public static boolean isVirtualActivity(String activityType) {
        return activityType != null && activityType.toLowerCase().startsWith("virtual");
    }

    /** Trim a normalized streams object ({time:[], latlng:[ [lat,lng], ... ]}). */
    public static void trimNormalized(JsonNode streams) {
        trimNormalized(streams, null);
    }

    /** Trim a normalized streams object unless the activity is virtual. */
    public static void trimNormalized(JsonNode streams, String activityType) {
        if (isVirtualActivity(activityType) || streams == null || !streams.isObject()) return;
        JsonNode time = streams.get("time");
        JsonNode latlng = streams.get("latlng");
        if (latlng instanceof ArrayNode arr) {
            if (time instanceof ArrayNode t) trimByTime(t, arr);
            else trimByCount(arr);
        }
    }

    /** Trim an Intervals-format streams array ([{type:"time",data:[...]}, ...]).
     *  The latlng stream is dual-channel: data = lat series, data2 = lng series,
     *  one point per index — both channels are nulled together. */
    public static void trimStreamsArray(JsonNode streams) {
        trimStreamsArray(streams, null);
    }

    /** Trim an Intervals-format streams array unless the activity is virtual. */
    public static void trimStreamsArray(JsonNode streams, String activityType) {
        if (isVirtualActivity(activityType) || streams == null || !streams.isArray()) return;
        ArrayNode timeData = null, latlngData = null, latlngData2 = null;
        for (JsonNode el : streams) {
            if (!(el.get("data") instanceof ArrayNode data)) continue;
            String type = el.path("type").asText("");
            if ("time".equals(type)) timeData = data;
            else if ("latlng".equals(type)) {
                latlngData = data;
                if (el.get("data2") instanceof ArrayNode d2) latlngData2 = d2;
            }
        }
        if (latlngData == null) return;
        if (latlngData2 != null) {
            if (timeData != null) trimByTimeDual(timeData, latlngData, latlngData2);
            else trimByCountDual(latlngData, latlngData2);
        } else if (timeData != null) trimByTime(timeData, latlngData);
        else trimByCount(latlngData);
    }

    /** Trim a map payload's latlngs array ([lat,lng] pairs, no time axis). */
    public static void trimLatlngs(JsonNode latlngs) {
        trimLatlngs(latlngs, null);
    }

    /** Trim a map payload's latlngs array unless the activity is virtual. */
    public static void trimLatlngs(JsonNode latlngs, String activityType) {
        if (!isVirtualActivity(activityType) && latlngs instanceof ArrayNode arr) trimByCount(arr);
    }

    private static void trimByTime(ArrayNode time, ArrayNode latlng) {
        // latlng may be [[lat,lng],...] pairs or flat [lat,lng,lat,lng,...]
        boolean pairs = latlng.size() > 1 && latlng.get(1).isArray();
        int points = pairs ? latlng.size() : latlng.size() / 2;
        int n = Math.min(time.size(), points);
        if (n < 2) return;
        double t0 = time.get(0).asDouble();
        double t1 = time.get(n - 1).asDouble();
        double dur = t1 - t0;
        if (dur <= 0) return;
        double trim = Math.min(MAX_TRIM_S, Math.max(MIN_TRIM_S, dur * TRIM_FRACTION));
        double startCut = t0 + trim;
        double endCut = t1 - trim;
        for (int i = 0; i < n; i++) {
            double t = time.get(i).asDouble();
            if (t < startCut || t > endCut) {
                nullPoint(latlng, pairs ? i : i * 2, pairs);
            }
        }
    }

    private static void trimByCount(ArrayNode latlng) {
        int size = latlng.size();
        if (size < 2) return;
        // Pairs [[lat,lng],...] count as one point; flat arrays step by 2.
        boolean pairs = latlng.get(1) != null && latlng.get(1).isArray();
        int points = pairs ? size : size / 2;
        if (points < 2) return;
        int trim = Math.min(MAX_TRIM_POINTS, (int) Math.ceil(points * TRIM_FRACTION));
        if (trim < 1) trim = 1;
        if (2 * trim >= points) trim = Math.max(1, points / 4);
        int step = pairs ? 1 : 2;
        for (int i = 0; i < trim; i++) {
            nullPoint(latlng, i * step, pairs);
            nullPoint(latlng, (points - 1 - i) * step, pairs);
        }
    }

    private static void nullPoint(ArrayNode latlng, int idx, boolean pairs) {
        if (idx < 0 || idx >= latlng.size()) return;
        latlng.set(idx, NullNode.getInstance());
        if (!pairs && idx + 1 < latlng.size()) latlng.set(idx + 1, NullNode.getInstance());
    }

    /** Trim dual-channel latlng (data = lat, data2 = lng) using the time axis. */
    private static void trimByTimeDual(ArrayNode time, ArrayNode d1, ArrayNode d2) {
        int n = Math.min(time.size(), Math.min(d1.size(), d2.size()));
        if (n < 2) return;
        double t0 = time.get(0).asDouble();
        double t1 = time.get(n - 1).asDouble();
        double dur = t1 - t0;
        if (dur <= 0) return;
        double trim = Math.min(MAX_TRIM_S, Math.max(MIN_TRIM_S, dur * TRIM_FRACTION));
        double startCut = t0 + trim;
        double endCut = t1 - trim;
        for (int i = 0; i < n; i++) {
            double t = time.get(i).asDouble();
            if (t < startCut || t > endCut) {
                d1.set(i, NullNode.getInstance());
                d2.set(i, NullNode.getInstance());
            }
        }
    }

    /** Trim dual-channel latlng without a time axis — same count fraction. */
    private static void trimByCountDual(ArrayNode d1, ArrayNode d2) {
        int points = Math.min(d1.size(), d2.size());
        if (points < 2) return;
        int trim = Math.min(MAX_TRIM_POINTS, (int) Math.ceil(points * TRIM_FRACTION));
        if (trim < 1) trim = 1;
        if (2 * trim >= points) trim = Math.max(1, points / 4);
        for (int i = 0; i < trim; i++) {
            d1.set(i, NullNode.getInstance());
            d2.set(i, NullNode.getInstance());
            d1.set(points - 1 - i, NullNode.getInstance());
            d2.set(points - 1 - i, NullNode.getInstance());
        }
    }
}
