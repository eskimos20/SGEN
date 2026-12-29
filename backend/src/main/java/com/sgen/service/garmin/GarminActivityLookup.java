package com.sgen.service.garmin;

import com.sgen.entity.GarminActivity;
import com.sgen.repository.GarminActivityRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Resolves `garmin_`-prefixed activity ids to their entity with the
 * ownership check applied — the routing rule for garmin_ ids lives here
 * so no service re-implements the parse/lookup/authorize chain.
 */
@Component
@RequiredArgsConstructor
public class GarminActivityLookup {

    private final GarminActivityRepository garminActivityRepository;

    public static final String ID_PREFIX = "garmin_";

    public static Long garminIdOf(String activityId) {
        return Long.parseLong(activityId.substring(ID_PREFIX.length()));
    }

    /** The activity or an IllegalArgumentException when missing/foreign. */
    public GarminActivity requireOwned(Long userId, String activityId) {
        Long gid = garminIdOf(activityId);
        GarminActivity act = garminActivityRepository.findById(gid)
                .orElseThrow(() -> new IllegalArgumentException("Activity not found: " + activityId));
        if (!act.getUserId().equals(userId)) {
            throw new IllegalArgumentException("Activity does not belong to user");
        }
        return act;
    }

    /** Null instead of an exception — for read paths that treat a missing
     *  local activity as "not ours, fall through to the API path". */
    public GarminActivity findOwned(Long userId, String activityId) {
        Long gid = garminIdOf(activityId);
        return garminActivityRepository.findById(gid)
                .filter(a -> a.getUserId().equals(userId))
                .orElse(null);
    }
}
