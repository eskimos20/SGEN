package com.sgen.service.importing;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class TcxFileParserTest {

    private static final String TCX = """
        <?xml version="1.0" encoding="UTF-8"?>
        <TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
          <Activities>
            <Activity Sport="Biking">
              <Lap StartTime="2026-10-27T07:30:00.000Z">
                <TotalTimeSeconds>600.0</TotalTimeSeconds>
                <DistanceMeters>5000.0</DistanceMeters>
                <Calories>150</Calories>
                <Track>
                  <Trackpoint>
                    <Time>2026-10-27T07:30:00.000Z</Time>
                    <Position><LatitudeDegrees>57.7</LatitudeDegrees><LongitudeDegrees>11.9</LongitudeDegrees></Position>
                    <AltitudeMeters>50.0</AltitudeMeters>
                    <DistanceMeters>0.0</DistanceMeters>
                    <HeartRateBpm><Value>120</Value></HeartRateBpm>
                    <Cadence>85</Cadence>
                    <Extensions><TPX><Speed>8.0</Speed><Watts>200</Watts></TPX></Extensions>
                  </Trackpoint>
                  <Trackpoint>
                    <Time>2026-10-27T07:30:01.000Z</Time>
                    <Position><LatitudeDegrees>57.7001</LatitudeDegrees><LongitudeDegrees>11.9001</LongitudeDegrees></Position>
                    <AltitudeMeters>52.0</AltitudeMeters>
                    <DistanceMeters>8.0</DistanceMeters>
                    <HeartRateBpm><Value>125</Value></HeartRateBpm>
                    <Cadence>87</Cadence>
                    <Extensions><TPX><Speed>8.2</Speed><Watts>210</Watts></TPX></Extensions>
                  </Trackpoint>
                  <Trackpoint>
                    <Time>2026-10-27T07:30:02.000Z</Time>
                    <DistanceMeters>16.5</DistanceMeters>
                    <HeartRateBpm><Value>130</Value></HeartRateBpm>
                  </Trackpoint>
                </Track>
              </Lap>
              <Lap StartTime="2026-10-27T07:40:00.000Z">
                <TotalTimeSeconds>600.0</TotalTimeSeconds>
                <DistanceMeters>5000.0</DistanceMeters>
                <Calories>160</Calories>
                <Track>
                  <Trackpoint>
                    <Time>2026-10-27T07:40:00.000Z</Time>
                    <HeartRateBpm><Value>150</Value></HeartRateBpm>
                  </Trackpoint>
                </Track>
              </Lap>
            </Activity>
          </Activities>
        </TrainingCenterDatabase>
        """;

    @Test
    void parsesSummaryAcrossLaps() {
        ParsedActivity out = TcxFileParser.parse(TCX.getBytes());
        assertEquals(1793086200L, out.startTimeSeconds, "2026-10-27T07:30:00Z");
        assertEquals(1200, out.durationSeconds, "durations accumulate across laps");
        assertEquals(10000.0, out.distanceMeters, 0.01, "distances accumulate");
        assertEquals(310, out.calories, "calories accumulate");
    }

    @Test
    void parsesStreamSamples() {
        ParsedActivity out = TcxFileParser.parse(TCX.getBytes());
        assertEquals(4, out.time.size());
        assertEquals(0.0, out.time.get(0));
        assertEquals(1.0, out.time.get(1));
        assertEquals(120, out.heartrate.get(0));
        assertEquals(200.0, out.watts.get(0));
        assertEquals(8.0, out.velocity.get(0));
        assertEquals(57.7, out.latlng.get(0)[0], 1e-9);
        assertNull(out.latlng.get(2), "trackpoint without position yields null");
    }

    @Test
    void aggregatesHrAndPowerFromSamples() {
        ParsedActivity out = TcxFileParser.parse(TCX.getBytes());
        assertEquals(150, out.maxHr);
        assertEquals(210.0, out.maxPower);
        assertTrue(out.avgHr > 120 && out.avgHr <= 150);
    }

    @Test
    void lapBoundariesAfterTheFirst() {
        ParsedActivity out = TcxFileParser.parse(TCX.getBytes());
        assertEquals(1, out.lapStartTimes.size(), "only subsequent lap boundaries are stored");
    }

    @Test
    void sportTokenComesFromActivityAttribute() {
        assertEquals("Biking", TcxFileParser.parse(TCX.getBytes()).sportToken);
    }

    @Test
    void rejectsGarbage() {
        assertThrows(IllegalArgumentException.class, () -> TcxFileParser.parse("not xml".getBytes()));
    }
}
