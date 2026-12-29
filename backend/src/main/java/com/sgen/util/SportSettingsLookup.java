package com.sgen.util;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Pure read-only lookups against an Intervals.icu sport-settings array
 * (the `sportSettings` document). No state, no I/O — given the JsonNode,
 * answer what a sport's FTP/LTHR/max-HR/zone bounds are.
 */
public final class SportSettingsLookup {

    private SportSettingsLookup() {}

    public static Integer getFtpForSport(JsonNode sportSettings, String sportType) {
        return getValueForSport(sportSettings, sportType, "ftp");
    }

    /**
     * Extract the current indoor FTP for a given sport type, falling back to
     * regular FTP when no indoor FTP is configured.
     */
    public static Integer getIndoorFtpForSport(JsonNode sportSettings, String sportType) {
        Integer indoorFtp = getValueForSport(sportSettings, sportType, "indoor_ftp");
        return (indoorFtp != null && indoorFtp > 0) ? indoorFtp : getFtpForSport(sportSettings, sportType);
    }

    /**
     * Extract the current LTHR for a given sport type from a sport-settings array.
     */
    public static Integer getLthrForSport(JsonNode sportSettings, String sportType) {
        return getValueForSport(sportSettings, sportType, "lthr");
    }

    /**
     * Extract the max HR for a sport type — falls back to the first
     * configured max_hr across all sport settings when the requested
     * sport does not define one.
     */
    public static Integer getMaxHrForSport(JsonNode sportSettings, String sportType) {
        Integer v = getValueForSport(sportSettings, sportType, "max_hr");
        if (v != null) return v;
        if (sportSettings != null && sportSettings.isArray()) {
            for (JsonNode setting : sportSettings) {
                JsonNode m = setting.get("max_hr");
                if (m != null && m.isInt() && m.asInt() > 0) return m.asInt();
            }
        }
        return null;
    }

    /**
     * Zone upper-bound array for a sport — "hr_zones" (absolute BPM) or
     * "power_zones" (% of FTP). Returns null when the sport or field is unset.
     */
    public static double[] getZoneBoundsForSport(JsonNode sportSettings, String sportType, String field) {
        if (sportSettings == null || !sportSettings.isArray() || sportType == null) {
            return null;
        }
        for (JsonNode setting : sportSettings) {
            JsonNode types = setting.get("types");
            if (types != null && types.isArray()) {
                for (JsonNode type : types) {
                    if (type.asText().equalsIgnoreCase(sportType)) {
                        JsonNode arr = setting.get(field);
                        if (arr == null || !arr.isArray() || arr.size() == 0) return null;
                        double[] out = new double[arr.size()];
                        for (int i = 0; i < arr.size(); i++) out[i] = arr.get(i).asDouble();
                        return out;
                    }
                }
            }
        }
        return null;
    }

    private static Integer getValueForSport(JsonNode sportSettings, String sportType, String field) {
        if (sportSettings == null || !sportSettings.isArray() || sportType == null) {
            return null;
        }
        for (JsonNode setting : sportSettings) {
            JsonNode types = setting.get("types");
            if (types != null && types.isArray()) {
                for (JsonNode type : types) {
                    if (type.asText().equalsIgnoreCase(sportType)) {
                        JsonNode value = setting.get(field);
                        return (value != null && !value.isNull()) ? value.asInt() : null;
                    }
                }
            }
        }
        return null;
    }
}
