package com.sgen.service.importing;

import com.garmin.fit.*;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * FIT binary files — the format Garmin devices and most platforms export.
 * Stream samples come from record messages; summary fields prefer the
 * session message, falling back to values aggregated from records so a
 * missing session never yields an empty activity.
 */
public final class FitFileParser {

    private FitFileParser() {}

    /** FIT timestamps count seconds since UTC 1989-12-31. */
    private static final long FIT_EPOCH_OFFSET = 631065600L;
    private static final double SEMICIRCLES_TO_DEG = 180.0 / 2147483648.0;

    public static boolean looksLikeFit(byte[] bytes) {
        return bytes != null && bytes.length > 14
                && bytes[8] == '.' && bytes[9] == 'F' && bytes[10] == 'I' && bytes[11] == 'T';
    }

    public static ParsedActivity parse(byte[] bytes) {
        ParsedActivity out = new ParsedActivity();
        List<LapMesg> laps = new ArrayList<>();

        Decode decode = new Decode();
        MesgBroadcaster broadcaster = new MesgBroadcaster(decode);

        long[] firstTs = {-1};
        double[] maxHrSeen = {0}, maxPowerSeen = {0}, maxSpeedSeen = {0};
        double[] hrSum = {0}, powerSum = {0}, cadenceSum = {0}, speedSum = {0};
        int[] hrN = {0}, powerN = {0}, cadenceN = {0}, speedN = {0};

        broadcaster.addListener((RecordMesgListener) mesg -> {
            Long ts = unixTime(mesg.getTimestamp());
            if (ts == null) return;
            if (firstTs[0] < 0) firstTs[0] = ts;
            out.time.add((double) (ts - firstTs[0]));
            Integer hr = intOrNull(mesg.getHeartRate());
            out.heartrate.add(hr != null ? hr : 0);
            Integer power = intOrNull(mesg.getPower());
            out.watts.add(power != null ? power.doubleValue() : 0);
            Float speed = mesg.getSpeed();
            out.velocity.add(speed != null ? speed.doubleValue() : 0);
            Float dist = mesg.getDistance();
            out.distance.add(dist != null ? dist.doubleValue() : 0);
            Float alt = mesg.getAltitude();
            out.altitude.add(alt != null ? alt.doubleValue() : 0);
            Integer cad = intOrNull(mesg.getCadence());
            out.cadence.add(cad != null ? cad.doubleValue() : 0);

            Integer latSemi = mesg.getPositionLat();
            Integer lngSemi = mesg.getPositionLong();
            if (latSemi != null && lngSemi != null) {
                out.latlng.add(new double[]{latSemi * SEMICIRCLES_TO_DEG, lngSemi * SEMICIRCLES_TO_DEG});
            } else {
                out.latlng.add(null);
            }

            if (hr != null && hr > 0) { hrSum[0] += hr; hrN[0]++; if (hr > maxHrSeen[0]) maxHrSeen[0] = hr; }
            if (power != null && power > 0) { powerSum[0] += power; powerN[0]++; if (power > maxPowerSeen[0]) maxPowerSeen[0] = power; }
            if (cad != null && cad > 0) { cadenceSum[0] += cad; cadenceN[0]++; }
            if (speed != null && speed > 0) { speedSum[0] += speed; speedN[0]++; if (speed > maxSpeedSeen[0]) maxSpeedSeen[0] = speed; }
        });

        broadcaster.addListener((LapMesgListener) laps::add);

        broadcaster.addListener((SessionMesgListener) mesg -> {
            Long ts = unixTime(mesg.getStartTime());
            if (ts != null) out.startTimeSeconds = ts;
            if (mesg.getSport() != null) out.sportToken = mesg.getSport().toString().toLowerCase();
            if (mesg.getTotalElapsedTime() != null) out.durationSeconds = Math.round(mesg.getTotalElapsedTime());
            if (mesg.getTotalDistance() != null) out.distanceMeters = mesg.getTotalDistance().doubleValue();
            if (mesg.getTotalCalories() != null) out.calories = mesg.getTotalCalories();
            if (mesg.getAvgHeartRate() != null) out.avgHr = (int) mesg.getAvgHeartRate();
            if (mesg.getMaxHeartRate() != null) out.maxHr = (int) mesg.getMaxHeartRate();
            if (mesg.getAvgPower() != null) out.avgPower = mesg.getAvgPower().doubleValue();
            if (mesg.getMaxPower() != null) out.maxPower = mesg.getMaxPower().doubleValue();
            if (mesg.getNormalizedPower() != null) out.normPower = mesg.getNormalizedPower().doubleValue();
            if (mesg.getAvgSpeed() != null) out.avgSpeed = mesg.getAvgSpeed().doubleValue();
            if (mesg.getAvgCadence() != null) out.avgCadence = mesg.getAvgCadence().doubleValue();
            if (mesg.getTotalAscent() != null) out.elevationGain = mesg.getTotalAscent().doubleValue();
            if (mesg.getTotalDescent() != null) out.elevationLoss = mesg.getTotalDescent().doubleValue();
        });

        try {
            broadcaster.run(new ByteArrayInputStream(bytes));
        } catch (Exception e) {
            throw new IllegalArgumentException("Not a valid FIT file: " + e.getMessage());
        }
        if (!out.hasSamples() && out.startTimeSeconds == null) {
            throw new IllegalArgumentException("FIT file contains no activity data");
        }

        // Fallbacks when no session message exists (truncated/manual exports).
        if (out.startTimeSeconds == null && firstTs[0] > 0) out.startTimeSeconds = firstTs[0];
        if (out.durationSeconds == null && !out.time.isEmpty()) {
            out.durationSeconds = (int) Math.round(out.time.get(out.time.size() - 1));
        }
        if (out.distanceMeters == null && !out.distance.isEmpty()) {
            out.distanceMeters = out.distance.stream().mapToDouble(Double::doubleValue).max().orElse(0);
        }
        if (out.avgHr == null && hrN[0] > 0) out.avgHr = (int) Math.round(hrSum[0] / hrN[0]);
        if (out.maxHr == null && maxHrSeen[0] > 0) out.maxHr = (int) maxHrSeen[0];
        if (out.avgPower == null && powerN[0] > 0) out.avgPower = powerSum[0] / powerN[0];
        if (out.maxPower == null && maxPowerSeen[0] > 0) out.maxPower = maxPowerSeen[0];
        if (out.avgCadence == null && cadenceN[0] > 0) out.avgCadence = cadenceSum[0] / cadenceN[0];
        if (out.avgSpeed == null && speedN[0] > 0) out.avgSpeed = speedSum[0] / speedN[0];

        // Lap boundaries after the first — the first lap always starts with
        // the activity itself, so only subsequent starts split intervals.
        Long actStart = out.startTimeSeconds;
        for (LapMesg lap : laps) {
            Long ts = unixTime(lap.getStartTime());
            if (ts != null && actStart != null && ts > actStart) out.lapStartTimes.add(ts);
        }
        return out;
    }

    private static Long unixTime(DateTime ts) {
        if (ts == null) return null;
        return ts.getTimestamp() + FIT_EPOCH_OFFSET;
    }

    private static Integer intOrNull(Short v) {
        return v != null ? (int) v : null;
    }

    private static Integer intOrNull(Integer v) {
        return v;
    }
}
