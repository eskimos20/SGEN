package com.sgen.util;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class StreamWindowsTest {

    private final ObjectMapper mapper = new ObjectMapper();

    private ArrayNode stream(double... values) {
        ArrayNode arr = mapper.createArrayNode();
        for (double v : values) arr.add(v);
        return arr;
    }

    @Test
    void exactSampleIsReturnedWhenPositive() {
        assertEquals(150, StreamWindows.positiveSampleAt(stream(100, 150, 120), 1));
    }

    @Test
    void scansBackwardWhenSampleIsZero() {
        assertEquals(140, StreamWindows.positiveSampleAt(stream(140, 0, 120), 1));
    }

    @Test
    void scansForwardWhenBackwardMisses() {
        assertEquals(130, StreamWindows.positiveSampleAt(stream(0, 0, 130), 0));
    }

    @Test
    void nearestPositiveSampleWinsRegardlessOfDirection() {
        // idx 2 is zero; 200 is one step forward, 100 is two steps back.
        assertEquals(200, StreamWindows.positiveSampleAt(stream(100, 0, 0, 200), 2));
    }

    @Test
    void backwardWinsAtEqualDistance() {
        // idx 1 is zero; both neighbors are positive at distance 1 — scan order picks backward.
        assertEquals(100, StreamWindows.positiveSampleAt(stream(100, 0, 200), 1));
    }

    @Test
    void clampsOutOfRangeIndexes() {
        assertEquals(150, StreamWindows.positiveSampleAt(stream(100, 150), 99));
        assertEquals(100, StreamWindows.positiveSampleAt(stream(100, 150), -5));
    }

    @Test
    void returnsNullWhenNoPositiveSampleExists() {
        assertNull(StreamWindows.positiveSampleAt(stream(0, 0, 0), 1));
        assertNull(StreamWindows.positiveSampleAt(null, 0));
        assertNull(StreamWindows.positiveSampleAt(stream(), 0));
    }

    @Test
    void givesUpAfterThirtySamples() {
        double[] zeros = new double[40];
        var arr = stream(zeros);
        arr.add(150); // positive sample 40 steps away — beyond the 30-sample reach
        assertNull(StreamWindows.positiveSampleAt(arr, 0));
    }
}
