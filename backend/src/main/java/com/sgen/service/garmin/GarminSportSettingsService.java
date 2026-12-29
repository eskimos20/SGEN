package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sgen.entity.LocalSportSettings;
import com.sgen.repository.LocalSportSettingsRepository;
import com.sgen.repository.UserRepository;
import com.sgen.service.IntervalsAthleteService;
import com.sgen.util.JsonPayloads;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Supplier;

/**
 * Resolves FTP/LTHR for a user+sport. For Garmin-connected users the athlete
 * mirror (intervals_athlete) is the source — it is refreshed ~daily by the
 * statistics fetch — with one bounded live fetch only when the mirror is
 * cold. Non-Garmin users keep the live Intervals lookup. Local
 * local_sport_settings rows are the final fallback. Shared by
 * TrainingLoadCalculator and GarminWorkoutMapper — single point of truth
 * for thresholds.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class GarminSportSettingsService {

    private final LocalSportSettingsRepository localSportSettingsRepository;
    private final IntervalsAthleteService intervalsAthleteService;
    private final UserRepository userRepository;
    private final IntervalsMirrorService intervalsMirrorService;
    private final IntervalsAthleteMirrorStore athleteMirrorStore;
    private final GarminClientFactory garminClientFactory;
    private final ObjectMapper objectMapper;

    public Double ftpWatts(Long userId, String sportKey) {
        return ftpWatts(userId, sportKey, null);
    }

    /**
     * FTP for a user+sport. When intervalsType is set (e.g. "NordicSki" — the
     * resolved Intervals type of the activity) it is matched against the
     * user's sport-settings `types` first; the sport_key-mapped type is the
     * fallback, then local_sport_settings.
     */
    public Double ftpWatts(Long userId, String sportKey, String intervalsType) {
        JsonNode settings = bestEffort(() -> sportSettings(userId), "Sport settings");
        if (settings != null) {
            for (String t : lookupTypes(sportKey, intervalsType)) {
                Integer ftp = bestEffort(() -> com.sgen.util.SportSettingsLookup.getFtpForSport(settings, t), "FTP");
                if (ftp != null && ftp > 0) return ftp.doubleValue();
            }
        }
        return localSportSettingsRepository.findByUserIdAndSportKey(userId, sportKeyOrDefault(sportKey))
                .map(LocalSportSettings::getFtp).map(Integer::doubleValue).orElse(null);
    }

    public Integer lthr(Long userId, String sportKey) {
        return lthr(userId, sportKey, null);
    }

    /** LTHR — same lookup order as {@link #ftpWatts}. */
    public Integer lthr(Long userId, String sportKey, String intervalsType) {
        JsonNode settings = bestEffort(() -> sportSettings(userId), "Sport settings");
        if (settings != null) {
            for (String t : lookupTypes(sportKey, intervalsType)) {
                Integer lthr = bestEffort(() -> com.sgen.util.SportSettingsLookup.getLthrForSport(settings, t), "LTHR");
                if (lthr != null && lthr > 0) return lthr;
            }
        }
        return localSportSettingsRepository.findByUserIdAndSportKey(userId, sportKeyOrDefault(sportKey))
                .map(LocalSportSettings::getLthr).orElse(null);
    }

    /**
     * Custom HR zone upper bounds in BPM from sport settings (hr_zones),
     * for the given sport. Null when not configured — callers should fall
     * back to %LTHR defaults.
     */
    public double[] hrZoneBoundsBpm(Long userId, String sportKey) {
        return hrZoneBoundsBpm(userId, sportKey, null);
    }

    public double[] hrZoneBoundsBpm(Long userId, String sportKey, String intervalsType) {
        return zoneBounds(userId, sportKey, intervalsType, "hr_zones");
    }

    /**
     * Custom power zone upper bounds in % of FTP from sport settings
     * (power_zones). Null when not configured.
     */
    public double[] powerZoneBoundsPct(Long userId, String sportKey) {
        return powerZoneBoundsPct(userId, sportKey, null);
    }

    public double[] powerZoneBoundsPct(Long userId, String sportKey, String intervalsType) {
        return zoneBounds(userId, sportKey, intervalsType, "power_zones");
    }

    private double[] zoneBounds(Long userId, String sportKey, String intervalsType, String field) {
        JsonNode settings = bestEffort(() -> sportSettings(userId), "Sport settings");
        if (settings != null) {
            for (String t : lookupTypes(sportKey, intervalsType)) {
                double[] b = bestEffort(() -> com.sgen.util.SportSettingsLookup.getZoneBoundsForSport(settings, t, field), "Zone bounds");
                if (b != null && b.length > 0) return b;
            }
        }
        return null;
    }

    /**
     * Sport-settings array for the user. Garmin-connected: the athlete
     * mirror first (refreshed ~daily by fetchMirroredDoc); a single live
     * fetch only when the mirror is cold, persisted right back so the next
     * lookup is local. Others: live Intervals (unchanged behavior).
     */
    private JsonNode sportSettings(Long userId) {
        boolean garmin = garminClientFactory.isConnected(userId);
        if (garmin) {
            String cached = athleteMirrorStore.findAthleteJson(userId, "sport-settings");
            JsonNode parsed = JsonPayloads.readOrNull(objectMapper, cached, "sport-settings");
            if (parsed != null) return parsed;
        }
        String username = userRepository.findById(userId).map(u -> u.getUsername()).orElse(null);
        if (username == null) return null;
        JsonNode settings = intervalsAthleteService.getSportSettings(username);
        if (settings != null && garmin) {
            bestEffort(() -> {
                athleteMirrorStore.saveAthleteProfile(userId, null,
                        writeOrNull(settings));
                return null;
            }, "Sport-settings mirror write");
        }
        return settings;
    }

    /** Athlete profile JSON — same mirror-first policy as sportSettings. */
    private JsonNode athlete(Long userId) {
        boolean garmin = garminClientFactory.isConnected(userId);
        if (garmin) {
            String cached = athleteMirrorStore.findAthleteJson(userId, "athlete");
            JsonNode parsed = JsonPayloads.readOrNull(objectMapper, cached, "athlete profile");
            if (parsed != null) return parsed;
        }
        String username = userRepository.findById(userId).map(u -> u.getUsername()).orElse(null);
        if (username == null) return null;
        return bestEffort(() -> {
            JsonNode a = (JsonNode) intervalsAthleteService.getAthleteProfile(username).get("athlete");
            if (a != null && garmin) {
                bestEffort(() -> {
                    athleteMirrorStore.saveAthleteProfile(userId, writeOrNull(a), null);
                    return null;
                }, "Athlete mirror write");
            }
            return a;
        }, "Athlete profile");
    }

    /**
     * Settings lookup order: the resolved Intervals activity type first
     * ("NordicSki"), then the coarse sport_key mapping ("other" → "Ride").
     */
    private List<String> lookupTypes(String sportKey, String intervalsType) {
        List<String> out = new ArrayList<>(2);
        if (intervalsType != null && !intervalsType.isBlank()) out.add(intervalsType);
        String mapped = toIntervalsType(sportKey);
        if (!out.contains(mapped)) out.add(mapped);
        return out;
    }

    /** Athlete resting HR (icu_resting_hr). */
    public Integer restingHr(Long userId) {
        JsonNode athlete = bestEffort(() -> athlete(userId), "Athlete profile");
        int rhr = athlete != null ? athlete.path("icu_resting_hr").asInt(0) : 0;
        return rhr > 0 ? rhr : null;
    }

    /** Athlete sex from the profile ("M"/"F"). */
    public String sex(Long userId) {
        JsonNode athlete = bestEffort(() -> athlete(userId), "Athlete profile");
        String sex = athlete != null ? athlete.path("sex").asText(null) : null;
        return sex != null && !sex.isBlank() ? sex : null;
    }

    /** Max HR for a sport — sport-settings, any sport's max as fallback. */
    public Integer maxHr(Long userId, String sportKey) {
        return maxHr(userId, sportKey, null);
    }

    public Integer maxHr(Long userId, String sportKey, String intervalsType) {
        JsonNode settings = bestEffort(() -> sportSettings(userId), "Sport settings");
        if (settings == null) return null;
        String preferred = intervalsType != null && !intervalsType.isBlank()
                ? intervalsType : toIntervalsType(sportKey);
        Integer maxHr = bestEffort(() -> com.sgen.util.SportSettingsLookup.getMaxHrForSport(settings, preferred), "Max HR");
        return maxHr != null && maxHr > 0 ? maxHr : null;
    }

    private String writeOrNull(JsonNode node) {
        try {
            return objectMapper.writeValueAsString(node);
        } catch (Exception e) {
            log.warn("JSON serialization failed: {}", e.getMessage());
            return null;
        }
    }

    private String sportKeyOrDefault(String sportKey) {
        return sportKey != null ? sportKey : "ride";
    }

    private String toIntervalsType(String sportKey) {
        if (sportKey == null) return "Ride";
        return switch (sportKey) {
            case "run" -> "Run";
            case "swim" -> "Swim";
            case "walk" -> "Walk";
            default -> "Ride";
        };
    }

    /**
     * Mirror/upstream lookups are best-effort — a failure must never block
     * the local fallback, but must not be invisible either.
     */
    private <T> T bestEffort(Supplier<T> lookup, String what) {
        try {
            return lookup.get();
        } catch (Exception e) {
            log.debug("{} lookup failed, falling back: {}", what, e.getMessage());
            return null;
        }
    }
}
