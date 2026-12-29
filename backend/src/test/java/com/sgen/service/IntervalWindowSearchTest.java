package com.sgen.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class IntervalWindowSearchTest {

    private static final ObjectMapper M = new ObjectMapper();

    private IntervalWindowSearch.Series series(double start, double step, int n, double value) {
        java.util.List<Double> time = new java.util.ArrayList<>();
        java.util.List<Double> values = new java.util.ArrayList<>();
        for (int i = 0; i < n; i++) {
            time.add(start + i * step);
            values.add(value);
        }
        return new IntervalWindowSearch.Series(time, values);
    }

    @Test
    void extractSeriesReadsIntervalsArrayFormat() throws Exception {
        String json = "[{\"type\":\"time\",\"data\":[0,1,2,3]},{\"type\":\"watts\",\"data\":[100,200,300,400]}]";
        var s = IntervalWindowSearch.extractSeries(M.readTree(json), "watts");
        assertEquals(List.of(0.0, 1.0, 2.0, 3.0), s.time());
        assertEquals(List.of(100.0, 200.0, 300.0, 400.0), s.values());
    }

    @Test
    void extractSeriesReadsNormalizedObjectFormat() throws Exception {
        String json = "{\"time\":[0,1,2],\"watts\":[150,250,350]}";
        var s = IntervalWindowSearch.extractSeries(M.readTree(json), "watts");
        assertEquals(3, s.time().size());
        assertEquals(List.of(150.0, 250.0, 350.0), s.values());
    }

    @Test
    void extractSeriesIgnoresUnrelatedStreamTypes() throws Exception {
        String json = "[{\"type\":\"time\",\"data\":[0,1]},{\"type\":\"heartrate\",\"data\":[90,95]}]";
        var s = IntervalWindowSearch.extractSeries(M.readTree(json), "watts");
        assertEquals(2, s.time().size());
        assertTrue(s.values().isEmpty());
    }

    @Test
    void enumerateWindowsFindsConstantPowerWindowAtExactAverage() {
        // 1 sample/sec, constant 300W — every full window averages 300.
        var windows = IntervalWindowSearch.enumerateWindows(series(0, 1, 700, 300), 600);
        assertFalse(windows.isEmpty());
        for (var w : windows) {
            assertEquals(300.0, (Double) w.get("average"), 0.001);
        }
    }

    @Test
    void enumerateWindowsRespectsNinetyPercentMinimumDuration() {
        // Only 500s of data for a 600s target — under the 540s floor, no windows.
        var windows = IntervalWindowSearch.enumerateWindows(series(0, 1, 500, 300), 600);
        assertTrue(windows.isEmpty());
    }

    @Test
    void enumerateWindowsDefaultsToTenMinutesWhenDurationMissing() {
        var windows = IntervalWindowSearch.enumerateWindows(series(0, 1, 700, 300), null);
        assertFalse(windows.isEmpty());
    }

    @Test
    void applyTimeFiltersDropsWarmupWindows() {
        var series = series(0, 1, 700, 300);
        var windows = IntervalWindowSearch.enumerateWindows(series, 600);
        IntervalWindowSearch.applyTimeFilters(windows, series.time(), 120, null);
        for (var w : windows) {
            double startTime = series.time().get((Integer) w.get("start_index"));
            assertTrue(startTime >= 120, "window inside warmup survived the filter");
        }
    }

    @Test
    void applyTimeFiltersDropsCooldownWindows() {
        var series = series(0, 1, 700, 300);
        var windows = IntervalWindowSearch.enumerateWindows(series, 600);
        double end = series.time().get(series.time().size() - 1);
        IntervalWindowSearch.applyTimeFilters(windows, series.time(), null, 60);
        for (var w : windows) {
            double endTime = series.time().get((Integer) w.get("end_index"));
            assertTrue(endTime <= end - 60, "window inside cooldown survived the filter");
        }
    }

    @Test
    void selectNonOverlappingPicksHighestAveragesWithoutOverlap() {
        // Three strong 60s blocks at t=100, 300, 500 surrounded by zeros.
        java.util.List<Double> time = new java.util.ArrayList<>();
        java.util.List<Double> values = new java.util.ArrayList<>();
        for (int i = 0; i < 600; i++) {
            time.add((double) i);
            boolean strong = (i >= 100 && i < 160) || (i >= 300 && i < 360) || (i >= 500 && i < 560);
            values.add(strong ? 300.0 : 0.0);
        }
        var series = new IntervalWindowSearch.Series(time, values);
        var windows = IntervalWindowSearch.enumerateWindows(series, 60);
        var selected = IntervalWindowSearch.selectNonOverlapping(windows, 3);

        assertEquals(3, selected.size());
        // Chronological order even though selection is highest-first.
        for (int i = 1; i < selected.size(); i++) {
            assertTrue((Integer) selected.get(i).get("start_index")
                    > (Integer) selected.get(i - 1).get("start_index"));
        }
        // No two selected windows overlap.
        for (int i = 0; i < selected.size(); i++) {
            for (int j = i + 1; j < selected.size(); j++) {
                int aStart = (Integer) selected.get(i).get("start_index");
                int aEnd = (Integer) selected.get(i).get("end_index");
                int bStart = (Integer) selected.get(j).get("start_index");
                int bEnd = (Integer) selected.get(j).get("end_index");
                assertTrue(aEnd <= bStart || bEnd <= aStart, "overlapping windows selected");
            }
        }
        // Each selected window should sit on a strong block.
        for (var w : selected) {
            assertTrue((Double) w.get("average") > 100, "selected window missed the strong blocks");
        }
    }
}
