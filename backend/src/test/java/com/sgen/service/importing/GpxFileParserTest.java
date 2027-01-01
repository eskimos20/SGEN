package com.sgen.service.importing;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class GpxFileParserTest {

    private static final String GPX = """
        <?xml version="1.0" encoding="UTF-8"?>
        <gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"
             xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
          <trk>
            <name>Morning Ride</name>
            <trkseg>
              <trkpt lat="57.7000" lon="11.9000">
                <ele>50.0</ele><time>2026-10-27T07:30:00Z</time>
                <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>120</gpxtpx:hr><gpxtpx:cad>85</gpxtpx:cad><gpxtpx:power>200</gpxtpx:power></gpxtpx:TrackPointExtension></extensions>
              </trkpt>
              <trkpt lat="57.7001" lon="11.9001">
                <ele>52.0</ele><time>2026-10-27T07:30:10Z</time>
                <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>125</gpxtpx:hr><gpxtpx:power>210</gpxtpx:power></gpxtpx:TrackPointExtension></extensions>
              </trkpt>
              <trkpt lat="57.7002" lon="11.9002">
                <ele>55.0</ele><time>2026-10-27T07:30:20Z</time>
              </trkpt>
            </trkseg>
          </trk>
        </gpx>
        """;

    @Test
    void derivesDurationAndDistanceFromTrackpoints() {
        ParsedActivity out = GpxFileParser.parse(GPX.getBytes());
        assertEquals(20, out.durationSeconds);
        assertTrue(out.distanceMeters > 10 && out.distanceMeters < 40,
                "two short hops: " + out.distanceMeters);
    }

    @Test
    void readsExtensionHrAndPower() {
        ParsedActivity out = GpxFileParser.parse(GPX.getBytes());
        assertEquals(120, out.heartrate.get(0));
        assertEquals(125, out.heartrate.get(1));
        assertEquals(200.0, out.watts.get(0));
        assertEquals(125, out.maxHr);
        assertEquals(210.0, out.maxPower);
        assertEquals("Morning Ride", out.name);
    }

    @Test
    void derivesVelocityFromDistanceWhenAbsent() {
        ParsedActivity out = GpxFileParser.parse(GPX.getBytes());
        assertTrue(out.velocity.get(1) > 0.5, "speed derived from positional delta");
    }

    @Test
    void computesElevationGain() {
        ParsedActivity out = GpxFileParser.parse(GPX.getBytes());
        assertEquals(5.0, out.elevationGain, 0.01, "50 -> 55 uphill total");
    }

    @Test
    void rejectsTracklessFile() {
        String empty = "<?xml version=\"1.0\"?><gpx><trk><trkseg></trkseg></trk></gpx>";
        assertThrows(IllegalArgumentException.class, () -> GpxFileParser.parse(empty.getBytes()));
    }
}
