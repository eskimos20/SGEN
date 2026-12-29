package com.sgen.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sgen.service.IntervalsClientFactory.ApiContext;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
@Slf4j
public class IntervalsAthleteService {

    private final com.sgen.service.IntervalsApiClient intervalsApi;
    private final UserService userService;
    private final IntervalsClientFactory clientFactory;
    private final ObjectMapper objectMapper;
    private final ZwiftService zwiftService;
    private final com.sgen.util.IntervalsApiRateLimiter rateLimiter;
    private final com.sgen.service.garmin.GarminClientFactory garminClientFactory;
    private final com.sgen.service.garmin.IntervalsMirrorService intervalsMirrorService;

    @Value("${intervals.api.base-url}")
    private String intervalsBaseUrl;

    private volatile List<String> cachedActivityTypes = null;
    private volatile long activityTypesCacheTime = 0;
    private static final long CACHE_DURATION_MS = 24 * 60 * 60 * 1000;

    public Map<String, Object> getAthleteProfile(String username) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        String athleteId = ctx.user.getIntervalsAthleteId();
        Map<String, Object> profile = new HashMap<>();
        boolean garmin = garminClientFactory.isConnected(ctx.user.getId());

        // Garmin-connected: the athlete mirror (kept ~daily-fresh by the
        // statistics fetch) serves both docs — only cold pieces hit the API.
        if (garmin) {
            String cachedAthlete = intervalsMirrorService.findAthleteJson(ctx.user.getId(), "athlete");
            if (cachedAthlete != null) {
                com.fasterxml.jackson.databind.JsonNode parsed = com.sgen.util.JsonPayloads.readOrNull(
                        objectMapper, cachedAthlete, "athlete profile");
                if (parsed != null) profile.put("athlete", parsed);
            }
            String cachedSettings = intervalsMirrorService.findAthleteJson(ctx.user.getId(), "sport-settings");
            if (cachedSettings != null) {
                com.fasterxml.jackson.databind.JsonNode parsed = com.sgen.util.JsonPayloads.readOrNull(
                        objectMapper, cachedSettings, "sport settings");
                if (parsed != null) profile.put("sportSettings", parsed);
            }
            if (profile.containsKey("athlete") && profile.containsKey("sportSettings")) {
                embedSportSettings(profile);
                log.debug("SOURCE=DB user {} athlete profile served from local mirror", username);
                return profile;
            }
        }

        if (!profile.containsKey("athlete")) {
            try {
                String athleteJson = intervalsApi.getString(ctx.client, "/api/v1/athlete/{id}", athleteId);
                profile.put("athlete", objectMapper.readTree(athleteJson));
                if (garmin) intervalsMirrorService.saveAthleteProfile(ctx.user.getId(), athleteJson, null);
            } catch (Exception e) {
                profile.put("athleteError", e.getMessage());
            }
        }

        // NOTE: GET /athlete/{id}/settings returns UI device settings that
        // collide with the athlete's icu_* provider fields. Do NOT merge it
        // over the athlete record — the Athlete schema itself carries the
        // authoritative sync toggles (per OpenAPI spec).

        if (!profile.containsKey("sportSettings")) {
            try {
                String sportSettingsJson = intervalsApi.getString(ctx.client, "/api/v1/athlete/{id}/sport-settings", athleteId);
                profile.put("sportSettings", objectMapper.readTree(sportSettingsJson));
                if (garmin) intervalsMirrorService.saveAthleteProfile(ctx.user.getId(), null, sportSettingsJson);
            } catch (Exception e) {
                profile.put("sportSettingsError", e.getMessage());
            }
        }

        embedSportSettings(profile);
        return profile;
    }

    /**
     * intervals.icu dropped the embedded sportSettings array from the
     * athlete document — consumers read athlete.sportSettings, so the
     * separately fetched array is embedded back for backwards compat.
     */
    private void embedSportSettings(Map<String, Object> profile) {
        if (profile.get("athlete") instanceof JsonNode a
                && profile.get("sportSettings") instanceof JsonNode ss) {
            intervalsMirrorService.embedSportSettings(a, ss);
        }
    }

    private static final Set<String> UPDATABLE_PROFILE_FIELDS = Set.of(
            "name", "city", "country", "weight", "height", "sex", "locale",
            "icu_date_of_birth", "icu_weight_target", "icu_resting_hr",
            // Connection sync toggles
            "icu_garmin_sync_activities", "icu_garmin_download_wellness", "icu_garmin_health",
            "icu_garmin_training", "icu_garmin_upload_workouts",
            "strava_sync_activities", "strava_sync_other_activities",
            "ignore_strava_gear", "update_strava_name", "add_weather_to_strava_descr",
            "icu_weight_sync",
            "zwift_sync_activities", "zwift_upload_workouts",
            "polar_sync_activities", "polar_download_wellness",
            "suunto_sync_activities", "suunto_download_wellness", "suunto_upload_workouts",
            "coros_sync_activities", "coros_download_wellness", "coros_upload_workouts",
            "wahoo_sync_activities", "wahoo_upload_workouts",
            "concept2_sync_activities",
            "zepp_sync_activities", "zepp_download_wellness", "zepp_upload_workouts",
            "huawei_sync_activities", "huawei_download_wellness", "huawei_upload_workouts"
    );

    /** NOTE: all sync-toggle fields above are writable via PUT /athlete/{id}
     *  (AthleteUpdateDTO in the OpenAPI spec). There is no /settings PUT. */

    public JsonNode updateAthleteProfile(String username, Map<String, Object> updates) {
        Map<String, Object> filtered = new HashMap<>();
        for (Map.Entry<String, Object> entry : updates.entrySet()) {
            String key = entry.getKey();
            if (UPDATABLE_PROFILE_FIELDS.contains(key)) {
                filtered.put(key, entry.getValue());
            } else {
                log.warn("Skipping unsupported athlete profile field: {} = {}", key, entry.getValue());
            }
        }

        if (filtered.isEmpty()) {
            log.warn("No valid fields to update for athlete profile, skipping API call");
            try { return objectMapper.readTree("{}"); }
            catch (Exception e) { throw new RuntimeException("Failed to create empty response"); }
        }

        ApiContext ctx = clientFactory.buildContext(userService, username);
        try {
            JsonNode result = objectMapper.createObjectNode();
            if (!filtered.isEmpty()) {
                log.info("Updating athlete profile for \"{}\", fields: {}", username, filtered.keySet());
                rateLimiter.acquire();
                String responseJson = ctx.client.put()
                        .uri("/api/v1/athlete/{id}", ctx.user.getIntervalsAthleteId())
                        .bodyValue(filtered)
                        .retrieve().bodyToMono(String.class).block();
                JsonNode echo = objectMapper.readTree(responseJson);
                for (String k : filtered.keySet()) {
                    log.info("PUT {}={} -> Intervals echo {}", k, filtered.get(k), echo.path(k));
                }
                result = echo;
                // Keep the athlete mirror fresh — Garmin-connected users
                // read settings/profile from it. The PUT echo is a slimmer
                // doc (no sportSettings/custom_items), so refetch the full
                // athlete doc rather than persisting the echo.
                if (garminClientFactory.isConnected(ctx.user.getId())) {
                    try {
                        String fresh = intervalsApi.getString(ctx.client,
                                "/api/v1/athlete/{id}", ctx.user.getIntervalsAthleteId());
                        intervalsMirrorService.saveAthleteProfile(
                                ctx.user.getId(), fresh, null);
                    } catch (Exception e) {
                        log.debug("Athlete mirror refresh failed, keeping stale copy: {}", e.getMessage());
                    }
                }
            }
            if (filtered.containsKey("weight") || filtered.containsKey("height")) {
                zwiftService.syncProfile(username, null);
            }
            return result;
        } catch (WebClientResponseException e) {
            log.error("Failed to update athlete profile: {} - Response body: {}", e.getMessage(), e.getResponseBodyAsString());
            throw new RuntimeException("Failed to update athlete profile: " + e.getMessage());
        } catch (Exception e) {
            log.error("Failed to update athlete profile: {}", e.getMessage());
            throw new RuntimeException("Failed to update athlete profile: " + e.getMessage());
        }
    }

    public JsonNode updateAthleteSportSettings(String username, Object updates) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        try {
            rateLimiter.acquire();
            String responseJson = ctx.client.put()
                    .uri("/api/v1/athlete/{id}/sport-settings/{sid}",
                            ctx.user.getIntervalsAthleteId(), ((Map<?, ?>) updates).get("id"))
                    .bodyValue(updates)
                    .retrieve().bodyToMono(String.class).block();
            JsonNode result = objectMapper.readTree(responseJson);
            refreshSportSettingsMirror(ctx);
            maybePushIndoorFtpToZwift(username, (Map<?, ?>) updates, result);
            return result;
        } catch (Exception e) {
            log.error("Failed to update athlete sport settings: {}", e.getMessage());
            throw new RuntimeException("Failed to update athlete sport settings: " + e.getMessage());
        }
    }

    /**
     * Refetch the full sport-settings array into the mirror so
     * Garmin-connected users see create/update/delete immediately
     * (mirror reads beat the API there).
     */
    private void refreshSportSettingsMirror(ApiContext ctx) {
        if (!garminClientFactory.isConnected(ctx.user.getId())) return;
        try {
            String fresh = intervalsApi.getString(ctx.client,
                    "/api/v1/athlete/{id}/sport-settings", ctx.user.getIntervalsAthleteId());
            intervalsMirrorService.saveAthleteProfile(ctx.user.getId(), null, fresh);
        } catch (Exception e) {
            log.debug("Sport-settings mirror refresh failed, keeping stale copy: {}", e.getMessage());
        }
    }

    /**
     * If the update set a new indoor_ftp on a cycling sport setting, push it
     * to the user's Zwift profile (when connected). Never fails the request.
     */
    private void maybePushIndoorFtpToZwift(String username, Map<?, ?> updates, JsonNode response) {
        try {
            Object indoorFtp = updates.get("indoor_ftp");
            if (!(indoorFtp instanceof Number) || ((Number) indoorFtp).intValue() <= 0) {
                return;
            }
            JsonNode types = response != null ? response.path("types") : null;
            if (types == null || !types.isArray() || types.isEmpty()) {
                types = findSportSettingTypes(username, updates.get("id"));
            }
            if (types == null) {
                return;
            }
            for (JsonNode type : types) {
                if (type.asText("").toLowerCase().contains("ride")) {
                    zwiftService.syncProfile(username, ((Number) indoorFtp).intValue());
                    return;
                }
            }
        } catch (Exception e) {
            log.warn("Failed to push indoor FTP to Zwift: {}", e.getMessage());
        }
    }

    private JsonNode findSportSettingTypes(String username, Object sportId) {
        JsonNode settings = getSportSettings(username);
        if (settings != null && settings.isArray() && sportId instanceof Number) {
            for (JsonNode setting : settings) {
                if (setting.path("id").asInt() == ((Number) sportId).intValue()) {
                    return setting.path("types");
                }
            }
        }
        return null;
    }

    public JsonNode createAthleteSportSettings(String username, Object sportData) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        try {
            rateLimiter.acquire();
            String responseJson = ctx.client.post()
                    .uri("/api/v1/athlete/{id}/sport-settings", ctx.user.getIntervalsAthleteId())
                    .bodyValue(sportData)
                    .retrieve().bodyToMono(String.class).block();
            refreshSportSettingsMirror(ctx);
            return objectMapper.readTree(responseJson);
        } catch (Exception e) {
            log.error("Failed to create athlete sport settings: {}", e.getMessage());
            throw new RuntimeException("Failed to create athlete sport settings: " + e.getMessage());
        }
    }

    public void deleteAthleteSportSettings(String username, int sportId) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        try {
            rateLimiter.acquire();
            ctx.client.delete()
                    .uri("/api/v1/athlete/{athleteId}/sport-settings/{sportId}",
                            ctx.user.getIntervalsAthleteId(), sportId)
                    .retrieve().bodyToMono(Void.class).block();
            refreshSportSettingsMirror(ctx);
        } catch (Exception e) {
            log.error("Failed to delete athlete sport settings {}: {}", sportId, e.getMessage());
            throw new RuntimeException("Failed to delete athlete sport settings: " + e.getMessage());
        }
    }

    public JsonNode getMatchingActivitiesForSportSettings(String username, int sportId) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        try {
            String responseJson = intervalsApi.getString(ctx.client, "/api/v1/athlete/{athleteId}/sport-settings/{id}/matching-activities",
                            ctx.user.getIntervalsAthleteId(), sportId);
            return objectMapper.readTree(responseJson);
        } catch (Exception e) {
            log.error("Failed to get matching activities for sport settings {}: {}", sportId, e.getMessage());
            throw new RuntimeException("Failed to get matching activities: " + e.getMessage());
        }
    }

    public JsonNode applySettingsToActivities(String username, int sportId) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        try {
            rateLimiter.acquire();
            String responseJson = ctx.client.put()
                    .uri("/api/v1/athlete/{athleteId}/sport-settings/{id}/apply",
                            ctx.user.getIntervalsAthleteId(), sportId)
                    .retrieve().bodyToMono(String.class).block();
            if (responseJson == null || responseJson.isBlank()) {
                return objectMapper.createObjectNode();
            }
            return objectMapper.readTree(responseJson);
        } catch (Exception e) {
            log.error("Failed to apply sport settings {} to activities: {}", sportId, e.getMessage());
            throw new RuntimeException("Failed to apply sport settings to activities: " + e.getMessage());
        }
    }

    public void updateSportSettingsFtp(String username, String sportType, Integer newFtp) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        try {
            String sportSettingsJson = intervalsApi.getString(ctx.client, "/api/v1/athlete/{id}/sport-settings", ctx.user.getIntervalsAthleteId());
            JsonNode sportSettings = objectMapper.readTree(sportSettingsJson);
            for (JsonNode setting : sportSettings) {
                JsonNode types = setting.get("types");
                if (types != null && types.isArray()) {
                    for (JsonNode type : types) {
                        if (type.asText().equalsIgnoreCase(sportType)) {
                            int sportId = setting.get("id").asInt();
                            Map<String, Object> upd = new HashMap<>();
                            upd.put("id", sportId);
                            upd.put("ftp", newFtp);
                            updateAthleteSportSettings(username, upd);
                            log.info("Updated FTP to {} for sport {} (id: {})", newFtp, sportType, sportId);
                            return;
                        }
                    }
                }
            }
            log.warn("No sport setting found for type: {}", sportType);
        } catch (Exception e) {
            log.error("Failed to update FTP for sport {}: {}", sportType, e.getMessage());
            throw new RuntimeException("Failed to update FTP: " + e.getMessage());
        }
    }

    public void updateSportSettingsIndoorFtp(String username, String sportType, Integer newFtp) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        try {
            String sportSettingsJson = intervalsApi.getString(ctx.client, "/api/v1/athlete/{id}/sport-settings", ctx.user.getIntervalsAthleteId());
            JsonNode sportSettings = objectMapper.readTree(sportSettingsJson);
            for (JsonNode setting : sportSettings) {
                JsonNode types = setting.get("types");
                if (types != null && types.isArray()) {
                    for (JsonNode type : types) {
                        if (type.asText().equalsIgnoreCase(sportType)) {
                            int sportId = setting.get("id").asInt();
                            Map<String, Object> upd = new HashMap<>();
                            upd.put("id", sportId);
                            upd.put("indoor_ftp", newFtp);
                            updateAthleteSportSettings(username, upd);
                            log.info("Updated indoor FTP to {} for sport {} (id: {})", newFtp, sportType, sportId);
                            return;
                        }
                    }
                }
            }
            log.warn("No sport setting found for type: {}", sportType);
        } catch (Exception e) {
            log.error("Failed to update indoor FTP for sport {}: {}", sportType, e.getMessage());
            throw new RuntimeException("Failed to update indoor FTP: " + e.getMessage());
        }
    }

    public void updateSportSettingsLthr(String username, String sportType, Integer newLthr) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        try {
            String sportSettingsJson = intervalsApi.getString(ctx.client, "/api/v1/athlete/{id}/sport-settings", ctx.user.getIntervalsAthleteId());
            JsonNode sportSettings = objectMapper.readTree(sportSettingsJson);
            for (JsonNode setting : sportSettings) {
                JsonNode types = setting.get("types");
                if (types != null && types.isArray()) {
                    for (JsonNode type : types) {
                        if (type.asText().equalsIgnoreCase(sportType)) {
                            int sportId = setting.get("id").asInt();
                            Map<String, Object> upd = new HashMap<>();
                            upd.put("id", sportId);
                            upd.put("lthr", newLthr);
                            updateAthleteSportSettings(username, upd);
                            log.info("Updated LTHR to {} for sport {} (id: {})", newLthr, sportType, sportId);
                            return;
                        }
                    }
                }
            }
            log.warn("No sport setting found for type: {}", sportType);
        } catch (Exception e) {
            log.error("Failed to update LTHR for sport {}: {}", sportType, e.getMessage());
            throw new RuntimeException("Failed to update LTHR: " + e.getMessage());
        }
    }

    /**
     * Fetch the raw sport-settings array for the athlete.
     * Returns null on failure.
     */
    public JsonNode getSportSettings(String username) {
        ApiContext ctx = clientFactory.buildContext(userService, username);
        if (garminClientFactory.isConnected(ctx.user.getId())) {
            String cached = intervalsMirrorService.findAthleteJson(ctx.user.getId(), "sport-settings");
            if (cached != null) {
                com.fasterxml.jackson.databind.JsonNode parsed = com.sgen.util.JsonPayloads.readOrNull(
                        objectMapper, cached, "sport settings");
                if (parsed != null) return parsed;
            }
        }
        try {
            String sportSettingsJson = intervalsApi.getString(ctx.client, "/api/v1/athlete/{id}/sport-settings", ctx.user.getIntervalsAthleteId());
            if (garminClientFactory.isConnected(ctx.user.getId()) && sportSettingsJson != null) {
                intervalsMirrorService.saveAthleteProfile(ctx.user.getId(), null, sportSettingsJson);
            }
            return objectMapper.readTree(sportSettingsJson);
        } catch (Exception e) {
            log.error("Failed to fetch sport settings for {}: {}", username, e.getMessage());
            return null;
        }
    }

    /**
     * Extract the current FTP for a given sport type from a sport-settings array.
     */
    public Integer getFtpForSport(JsonNode sportSettings, String sportType) {
        return getValueForSport(sportSettings, sportType, "ftp");
    }

    /**
     * Extract the current indoor FTP for a given sport type, falling back to
     * regular FTP when no indoor FTP is configured.
     */
    public Integer getIndoorFtpForSport(JsonNode sportSettings, String sportType) {
        Integer indoorFtp = getValueForSport(sportSettings, sportType, "indoor_ftp");
        return (indoorFtp != null && indoorFtp > 0) ? indoorFtp : getFtpForSport(sportSettings, sportType);
    }

    /**
     * Extract the current LTHR for a given sport type from a sport-settings array.
     */
    public Integer getLthrForSport(JsonNode sportSettings, String sportType) {
        return getValueForSport(sportSettings, sportType, "lthr");
    }

    /**
     * Extract the max HR for a sport type — falls back to the first
     * configured max_hr across all sport settings when the requested
     * sport does not define one.
     */
    public Integer getMaxHrForSport(JsonNode sportSettings, String sportType) {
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
    public double[] getZoneBoundsForSport(JsonNode sportSettings, String sportType, String field) {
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

    private Integer getValueForSport(JsonNode sportSettings, String sportType, String field) {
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

    public List<String> getAvailableActivityTypes() {
        if (cachedActivityTypes != null && (System.currentTimeMillis() - activityTypesCacheTime) < CACHE_DURATION_MS) {
            return cachedActivityTypes;
        }
        try {
            // The OpenAPI spec is ~1 MB — well over WebClient's 256 kB
            // default in-memory buffer.
            WebClient specClient = WebClient.builder()
                    .baseUrl(intervalsBaseUrl)
                    .exchangeStrategies(org.springframework.web.reactive.function.client.ExchangeStrategies.builder()
                            .codecs(c -> c.defaultCodecs().maxInMemorySize(8 * 1024 * 1024))
                            .build())
                    .build();
            String specJson = intervalsApi.getString(specClient, "/api/v1/docs");
            JsonNode spec = objectMapper.readTree(specJson);
            JsonNode categoryEnum = spec.path("components").path("schemas")
                    .path("CategorySummary").path("properties").path("category").path("enum");
            if (categoryEnum.isArray() && categoryEnum.size() > 0) {
                List<String> types = new ArrayList<>();
                for (JsonNode t : categoryEnum) types.add(t.asText());
                cachedActivityTypes = types;
                activityTypesCacheTime = System.currentTimeMillis();
                log.debug("Fetched {} activity types from Intervals.icu OpenAPI spec", types.size());
                return types;
            }
            log.warn("Could not find activity type enum in Intervals.icu OpenAPI spec");
            return List.of();
        } catch (Exception e) {
            log.error("Failed to fetch activity types from Intervals.icu OpenAPI spec: {}", e.getMessage());
            return List.of();
        }
    }
}
