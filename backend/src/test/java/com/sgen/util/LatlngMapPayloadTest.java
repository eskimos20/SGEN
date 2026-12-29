package com.sgen.util;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class LatlngMapPayloadTest {

    private final ObjectMapper mapper = new ObjectMapper();

    private ObjectNode streamsWithLatlng(double[][] pairs) {
        ObjectNode streams = mapper.createObjectNode();
        var ll = mapper.createArrayNode();
        for (double[] pair : pairs) {
            if (pair == null) ll.addNull();
            else ll.addArray().add(pair[0]).add(pair[1]);
        }
        streams.set("latlng", ll);
        return streams;
    }

    @Test
    void pairsFormatPassesThroughWhenTwoValidPointsExist() {
        var map = LatlngMapPayload.build(mapper, streamsWithLatlng(new double[][]{{57.7, 11.9}, {57.8, 12.0}, null}));
        assertTrue(map.has("latlngs"));
        assertEquals(3, map.get("latlngs").size(), "null holes stay in the stream");
    }

    @Test
    void noMapWhenFewerThanTwoValidPoints() {
        var map = LatlngMapPayload.build(mapper, streamsWithLatlng(new double[][]{{57.7, 11.9}, null, null}));
        assertFalse(map.has("latlngs"));
    }

    @Test
    void noMapForAllNullIndoorStream() {
        var map = LatlngMapPayload.build(mapper, streamsWithLatlng(new double[][]{null, null, null, null}));
        assertFalse(map.has("latlngs"), "indoor sessions must not produce an empty map box");
    }

    @Test
    void flatFormatIsConvertedToPairs() {
        ObjectNode streams = mapper.createObjectNode();
        var ll = mapper.createArrayNode();
        ll.add(57.7).add(11.9).add(57.8).add(12.0);
        streams.set("latlng", ll);

        var map = LatlngMapPayload.build(mapper, streams);
        assertTrue(map.has("latlngs"));
        assertEquals(2, map.get("latlngs").size());
        assertEquals(57.7, map.get("latlngs").get(0).get(0).asDouble(), 1e-9);
        assertEquals(11.9, map.get("latlngs").get(0).get(1).asDouble(), 1e-9);
    }

    @Test
    void flatFormatPreservesNullHoles() {
        ObjectNode streams = mapper.createObjectNode();
        var ll = mapper.createArrayNode();
        ll.add(57.7).add(11.9).addNull().addNull().add(57.8).add(12.0);
        streams.set("latlng", ll);

        var map = LatlngMapPayload.build(mapper, streams);
        assertTrue(map.has("latlngs"));
        assertEquals(3, map.get("latlngs").size());
        assertTrue(map.get("latlngs").get(1).isNull());
    }

    @Test
    void missingOrNullStreamYieldsNoMap() {
        assertFalse(LatlngMapPayload.build(mapper, null).has("latlngs"));
        assertFalse(LatlngMapPayload.build(mapper, mapper.createObjectNode()).has("latlngs"));
    }
}
