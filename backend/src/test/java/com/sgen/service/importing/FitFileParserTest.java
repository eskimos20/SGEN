package com.sgen.service.importing;

import com.garmin.fit.*;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Roundtrip through the SDK's own encoder — the file the parser reads is
 * a real FIT binary, so corrupted-framing bugs cannot hide.
 */
class FitFileParserTest {

    private static final long FIT_EPOCH_OFFSET = 631065600L;

    private byte[] encodeFit() {
        BufferEncoder encoder = new BufferEncoder();

        FileIdMesg fileId = new FileIdMesg();
        fileId.setType(File.ACTIVITY);
        encoder.write(fileId);

        long startUnix = 1793086200L; // 2026-10-27T07:30:00Z
        long fitStart = startUnix - FIT_EPOCH_OFFSET;

        for (int i = 0; i < 5; i++) {
            RecordMesg record = new RecordMesg();
            record.setTimestamp(new DateTime(fitStart + i));
            record.setHeartRate((short) (120 + i));
            record.setPower(200 + i);
            record.setSpeed(8.0f);
            record.setDistance((float) (i * 8));
            record.setAltitude(50.0f);
            record.setCadence((short) 85);
            record.setPositionLat((int) (57.7 * 2147483648.0 / 180.0));
            record.setPositionLong((int) (11.9 * 2147483648.0 / 180.0));
            encoder.write(record);
        }

        LapMesg lap = new LapMesg();
        lap.setStartTime(new DateTime(fitStart));
        encoder.write(lap);

        SessionMesg session = new SessionMesg();
        session.setStartTime(new DateTime(fitStart));
        session.setSport(Sport.CYCLING);
        session.setTotalElapsedTime(600.0f);
        session.setTotalDistance(5000.0f);
        session.setTotalCalories(150);
        session.setAvgHeartRate((short) 130);
        session.setMaxHeartRate((short) 150);
        session.setAvgPower(205);
        session.setMaxPower(220);
        session.setNormalizedPower(215);
        encoder.write(session);

        return encoder.close();
    }

    @Test
    void parsesSessionSummary() {
        ParsedActivity out = FitFileParser.parse(encodeFit());
        assertEquals(1793086200L, out.startTimeSeconds);
        assertEquals("cycling", out.sportToken);
        assertEquals(600, out.durationSeconds);
        assertEquals(5000.0, out.distanceMeters, 0.01);
        assertEquals(150, out.calories);
        assertEquals(130, out.avgHr);
        assertEquals(150, out.maxHr);
        assertEquals(205.0, out.avgPower);
        assertEquals(220.0, out.maxPower);
        assertEquals(215.0, out.normPower);
    }

    @Test
    void parsesRecordStream() {
        ParsedActivity out = FitFileParser.parse(encodeFit());
        assertEquals(5, out.time.size());
        assertEquals(0.0, out.time.get(0));
        assertEquals(4.0, out.time.get(4));
        assertEquals(120, out.heartrate.get(0));
        assertEquals(124, out.heartrate.get(4), "heart rate is 120 + sample index");
        assertEquals(200.0, out.watts.get(0));
        assertEquals(8.0, out.velocity.get(0), 0.001);
    }

    @Test
    void semicirclesConvertToDegrees() {
        ParsedActivity out = FitFileParser.parse(encodeFit());
        assertEquals(57.7, out.latlng.get(0)[0], 1e-4);
        assertEquals(11.9, out.latlng.get(0)[1], 1e-4);
    }

    @Test
    void detectsFitFraming() {
        assertTrue(FitFileParser.looksLikeFit(encodeFit()));
        assertFalse(FitFileParser.looksLikeFit("plain text".getBytes()));
    }

    @Test
    void rejectsNonFitBytes() {
        assertThrows(IllegalArgumentException.class, () -> FitFileParser.parse("garbage".getBytes()));
    }
}
