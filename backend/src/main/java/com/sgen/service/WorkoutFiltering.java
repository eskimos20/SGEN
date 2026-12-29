package com.sgen.service;

import com.sgen.model.WorkoutTemplate;

import java.util.List;
import java.util.Map;

/**
 * Shared filtering, sorting and category normalization for workout
 * templates — used by both the library (built-in) and custom (per-user)
 * workout services, which previously carried two copies of each rule.
 */
public final class WorkoutFiltering {

    private WorkoutFiltering() {}

    /** Canonical category names — loose spellings fold into the directory
     *  names used on disk. */
    public static String normalizeCategory(String category) {
        return Map.of("VO2Max", "VO2Max", "VO2max", "VO2Max", "Threshold", "Threshold",
                "Endurance", "Endurance", "SweetSpot", "SweetSpot", "Sweet Spot", "SweetSpot",
                "Sweetspot", "SweetSpot", "Tempo", "Tempo", "Anaerobic", "Anaerobic", "Sprint", "Sprint")
                .getOrDefault(category, category);
    }

    /** TSS/duration ranges are inclusive and only apply when both bounds
     *  are given; "both" sport means no sport filtering. */
    public static boolean matchesFilters(WorkoutTemplate w, Integer minTss, Integer maxTss,
                                         String sportType, Integer minDuration, Integer maxDuration) {
        int tss = w.getEstimatedTSS();
        int duration = w.getDurationMinutes();
        boolean tssMatch = (minTss == null || maxTss == null) || (tss >= minTss && tss <= maxTss);
        boolean durMatch = (minDuration == null || maxDuration == null) || (duration >= minDuration && duration <= maxDuration);
        if (!tssMatch || !durMatch) return false;
        if (sportType != null && !sportType.isEmpty() && !"both".equalsIgnoreCase(sportType)) {
            String zwoSportType = sportType.equalsIgnoreCase("Ride") ? "bike"
                    : sportType.equalsIgnoreCase("Run") ? "run" : sportType.toLowerCase();
            return zwoSportType.equalsIgnoreCase(w.getSportType());
        }
        return true;
    }

    /** In-place sort of workout info maps by category/tss/duration. */
    public static void sortWorkouts(List<Map<String, Object>> workouts, String sortBy, String sortOrder) {
        if (workouts == null || workouts.isEmpty() || sortBy == null || sortBy.isEmpty()) return;
        workouts.sort((a, b) -> {
            String key = sortBy.toLowerCase().equals("category") ? "category"
                    : sortBy.toLowerCase().equals("tss") ? "tss" : "duration";
            Object av = a.get(key), bv = b.get(key);
            if (av == null && bv == null) return 0;
            if (av == null) return sortOrder.equalsIgnoreCase("asc") ? 1 : -1;
            if (bv == null) return sortOrder.equalsIgnoreCase("asc") ? -1 : 1;
            int cmp = av instanceof String ? ((String) av).compareToIgnoreCase((String) bv)
                    : Double.compare(((Number) av).doubleValue(), ((Number) bv).doubleValue());
            return sortOrder.equalsIgnoreCase("desc") ? -cmp : cmp;
        });
    }
}
