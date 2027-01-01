package com.sgen.service.importing;

import java.util.ArrayList;
import java.util.List;

/**
 * Normalized result of parsing an activity file (FIT/TCX/GPX) — the shape
 * the import pipeline persists regardless of source format. Times are unix
 * seconds; stream columns are parallel arrays indexed by sample.
 */
public class ParsedActivity {
    public String name;
    /** File-format sport token, e.g. FIT "cycling" / TCX "Biking". */
    public String sportToken;
    public Long startTimeSeconds;
    public Integer startTimeOffsetSeconds;
    public Integer durationSeconds;
    public Double distanceMeters;
    public Integer calories;
    public Integer avgHr;
    public Integer maxHr;
    public Double avgPower;
    public Double maxPower;
    public Double normPower;
    public Double avgSpeed;
    public Double avgCadence;
    public Double elevationGain;
    public Double elevationLoss;

    /** Elapsed seconds from activity start, one per sample. */
    public final List<Double> time = new ArrayList<>();
    public final List<Double> watts = new ArrayList<>();
    public final List<Integer> heartrate = new ArrayList<>();
    public final List<Double> velocity = new ArrayList<>();
    public final List<Double> distance = new ArrayList<>();
    /** [lat, lng] pairs — null entries where the sample has no position. */
    public final List<double[]> latlng = new ArrayList<>();
    public final List<Double> altitude = new ArrayList<>();
    public final List<Double> cadence = new ArrayList<>();

    /** Lap boundaries as unix-second start times (first lap omitted — starts at activity start). */
    public final List<Long> lapStartTimes = new ArrayList<>();

    public boolean hasSamples() {
        return !time.isEmpty();
    }
}
