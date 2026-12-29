package com.sgen.service;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Pure sliding-window search over a time series: extract series from stream
 * payloads, enumerate fixed-duration windows, filter warmup/cooldown and pick
 * the highest-average non-overlapping set. No state, no I/O — the computation
 * behind compute-intervals and local best-efforts.
 */
public final class IntervalWindowSearch {

    private IntervalWindowSearch() {}

    public record Series(List<Double> time, List<Double> values) {}

    /** Extract time and value series — both the Intervals array format
     *  [{type,data}] and the normalized object format {time:[...],
     *  watts:[...]} used by locally stored Garmin streams. */
    public static Series extractSeries(JsonNode streams, String streamType) {
        List<Double> timeData = new ArrayList<>();
        List<Double> valueData = new ArrayList<>();

        if (streams.isArray()) {
            for (JsonNode stream : streams) {
                String type = stream.path("type").asText();
                JsonNode data = stream.path("data");
                if (!data.isArray()) continue;
                if ("time".equals(type)) {
                    for (JsonNode d : data) timeData.add(d.asDouble(0));
                } else if (streamType.equals(type)) {
                    for (JsonNode d : data) valueData.add(d.asDouble(0));
                }
            }
        } else if (streams.isObject()) {
            JsonNode t = streams.get("time");
            JsonNode v = streams.get(streamType);
            if (t != null && t.isArray()) for (JsonNode d : t) timeData.add(d.asDouble(0));
            if (v != null && v.isArray()) for (JsonNode d : v) valueData.add(d.asDouble(0));
        }
        return new Series(timeData, valueData);
    }

    /** Every sliding window of the target duration (10% tolerance),
     *  unsorted. */
    public static List<Map<String, Object>> enumerateWindows(Series series, Integer duration) {
        List<Map<String, Object>> allWindows = new ArrayList<>();
        List<Double> timeData = series.time();
        List<Double> valueData = series.values();
        int n = timeData.size();
        double windowSeconds = duration != null ? duration : 600;
        double minWindowSeconds = windowSeconds * 0.9;

        int left = 0;
        double windowSum = 0;

        for (int right = 0; right < n; right++) {
            windowSum += valueData.get(right);

            // Shrink window from left while duration exceeds target
            while (left < right && timeData.get(right) - timeData.get(left) > windowSeconds) {
                windowSum -= valueData.get(left);
                left++;
            }

            double actualDuration = timeData.get(right) - timeData.get(left);
            if (actualDuration >= minWindowSeconds) {
                int windowSize = right - left + 1;
                double avg = windowSum / windowSize;
                Map<String, Object> window = new HashMap<>();
                window.put("start_index", left);
                window.put("end_index", right);
                window.put("average", avg);
                window.put("duration", (int) Math.round(actualDuration));
                allWindows.add(window);
            }
        }
        return allWindows;
    }

    /** Drop windows inside the warmup (skipSeconds) and cooldown
     *  (cooldownSeconds from the end) periods. */
    public static void applyTimeFilters(List<Map<String, Object>> allWindows, List<Double> timeData,
                                        Integer skipSeconds, Integer cooldownSeconds) {
        if (skipSeconds != null && skipSeconds > 0) {
            final double skipTime = skipSeconds;
            allWindows.removeIf(w -> timeData.get((Integer) w.get("start_index")) < skipTime);
        }
        if (cooldownSeconds != null && cooldownSeconds > 0 && !allWindows.isEmpty()) {
            final double cooldownCutoff = timeData.get(timeData.size() - 1) - cooldownSeconds;
            allWindows.removeIf(w -> timeData.get((Integer) w.get("end_index")) > cooldownCutoff);
        }
    }

    /** Highest-average-first selection of non-overlapping windows,
     *  returned sorted chronologically by start time. */
    public static List<Map<String, Object>> selectNonOverlapping(List<Map<String, Object>> allWindows, Integer count) {
        allWindows.sort((a, b) -> Double.compare((Double) b.get("average"), (Double) a.get("average")));

        List<Map<String, Object>> selected = new ArrayList<>();
        for (Map<String, Object> window : allWindows) {
            if (selected.size() >= count) break;

            int startIdx = (Integer) window.get("start_index");
            int endIdx = (Integer) window.get("end_index");

            boolean overlaps = selected.stream().anyMatch(s -> {
                int sStart = (Integer) s.get("start_index");
                int sEnd = (Integer) s.get("end_index");
                return startIdx < sEnd && endIdx > sStart;
            });

            if (!overlaps) selected.add(window);
        }

        selected.sort((a, b) -> Integer.compare((Integer) a.get("start_index"), (Integer) b.get("start_index")));
        return selected;
    }
}
