package com.sgen.service;

import com.sgen.model.WorkoutTemplate;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class WorkoutFilteringTest {

    private WorkoutTemplate template(int tss, int durationMinutes, String sportType) {
        return WorkoutTemplate.builder()
                .estimatedTSS(tss)
                .durationMinutes(durationMinutes)
                .sportType(sportType)
                .build();
    }

    @Test
    void looseSpellingsFoldIntoCanonicalCategories() {
        assertEquals("SweetSpot", WorkoutFiltering.normalizeCategory("Sweet Spot"));
        assertEquals("SweetSpot", WorkoutFiltering.normalizeCategory("Sweetspot"));
        assertEquals("VO2Max", WorkoutFiltering.normalizeCategory("VO2max"));
        assertEquals("Threshold", WorkoutFiltering.normalizeCategory("Threshold"));
        assertEquals("Unknown", WorkoutFiltering.normalizeCategory("Unknown"));
    }

    @Test
    void tssAndDurationRangesAreInclusive() {
        var w = template(60, 60, "bike");
        assertTrue(WorkoutFiltering.matchesFilters(w, 60, 60, null, 60, 60));
        assertFalse(WorkoutFiltering.matchesFilters(w, 61, 100, null, null, null));
        assertFalse(WorkoutFiltering.matchesFilters(w, null, null, null, 61, 120));
    }

    @Test
    void missingBoundsDisableThatFilter() {
        var w = template(60, 60, "bike");
        assertTrue(WorkoutFiltering.matchesFilters(w, null, null, null, null, null));
        assertTrue(WorkoutFiltering.matchesFilters(w, 100, null, null, null, null), "single-sided range must not filter");
    }

    @Test
    void sportTypeBothMeansNoFiltering() {
        var bike = template(60, 60, "bike");
        assertTrue(WorkoutFiltering.matchesFilters(bike, null, null, "both", null, null));
        assertTrue(WorkoutFiltering.matchesFilters(bike, null, null, "Ride", null, null));
        assertFalse(WorkoutFiltering.matchesFilters(bike, null, null, "Run", null, null));
    }

    @Test
    void sortByTssDescending() {
        List<Map<String, Object>> workouts = new ArrayList<>();
        workouts.add(new HashMap<>(Map.of("tss", 50)));
        workouts.add(new HashMap<>(Map.of("tss", 100)));
        workouts.add(new HashMap<>(Map.of("tss", 75)));
        WorkoutFiltering.sortWorkouts(workouts, "tss", "desc");
        assertEquals(100, workouts.get(0).get("tss"));
        assertEquals(50, workouts.get(2).get("tss"));
    }

    @Test
    void sortByCategoryIsCaseInsensitive() {
        List<Map<String, Object>> workouts = new ArrayList<>();
        workouts.add(new HashMap<>(Map.of("category", "threshold")));
        workouts.add(new HashMap<>(Map.of("category", "Endurance")));
        WorkoutFiltering.sortWorkouts(workouts, "category", "asc");
        assertEquals("Endurance", workouts.get(0).get("category"));
    }

    @Test
    void nullValuesSortLast() {
        List<Map<String, Object>> workouts = new ArrayList<>();
        var withValue = new HashMap<String, Object>();
        withValue.put("tss", 50);
        var withoutValue = new HashMap<String, Object>();
        workouts.add(withoutValue);
        workouts.add(withValue);
        WorkoutFiltering.sortWorkouts(workouts, "tss", "asc");
        assertEquals(50, workouts.get(0).get("tss"));
    }

    @Test
    void nullOrEmptyInputIsANoOp() {
        WorkoutFiltering.sortWorkouts(null, "tss", "asc");
        WorkoutFiltering.sortWorkouts(new ArrayList<>(), "tss", "asc");
        List<Map<String, Object>> one = new ArrayList<>();
        one.add(new HashMap<>(Map.of("tss", 1)));
        WorkoutFiltering.sortWorkouts(one, null, "asc");
        assertEquals(1, one.get(0).get("tss"));
    }
}
