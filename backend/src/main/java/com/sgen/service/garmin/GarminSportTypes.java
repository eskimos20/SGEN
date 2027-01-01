package com.sgen.service.garmin;

/**
 * Buckets source-specific sport tokens (Garmin activity_type enums, FIT
 * session sports, TCX "Sport" attributes) onto SGEN's coarse sport groups.
 */
public final class GarminSportTypes {

    private GarminSportTypes() {}

    public static String normalize(String sportToken) {
        if (sportToken == null || sportToken.isBlank()) return "other";
        String t = sportToken.toUpperCase();
        if (t.contains("RUN") || t.contains("TRACK") || t.contains("TRAIL")
                || t.contains("TREADMILL") || t.contains("ULTRA") || t.contains("OBSTACLE")) return "run";
        if (t.contains("CYCL") || t.contains("BIKE") || t.contains("BIKING") || t.contains("BMX")
                || t.contains("GRAVEL") || t.contains("MTB") || t.contains("E_")) return "ride";
        if (t.contains("SWIM")) return "swim";
        if (t.contains("WALK") || t.contains("HIK")) return "walk";
        if (t.contains("STRENGTH") || t.contains("CARDIO") || t.contains("HIIT")) return "strength";
        return "other";
    }
}
