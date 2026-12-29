package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class MirrorPayloadsTest {

    private final MirrorPayloads payloads = new MirrorPayloads(new ObjectMapper());
    private static final ObjectMapper M = new ObjectMapper();

    @Test
    void emailsAreMaskedRecursivelyInObjects() throws Exception {
        var node = M.readTree("{\"name\":\"A\",\"contact\":\"mail me at foo@bar.com please\",\"nested\":{\"email\":\"x@y.se\"}}");
        payloads.sanitizePayloadPii(node);
        assertEquals("mail me at [redacted-email] please", node.get("contact").asText());
        assertEquals("[redacted-email]", node.get("nested").get("email").asText());
        assertEquals("A", node.get("name").asText());
    }

    @Test
    void emailsAreMaskedInsideArrays() throws Exception {
        var node = M.readTree("{\"list\":[\"a@b.com\",\"clean\",{\"deep\":\"c@d.org\"}]}");
        payloads.sanitizePayloadPii(node);
        assertEquals("[redacted-email]", node.get("list").get(0).asText());
        assertEquals("clean", node.get("list").get(1).asText());
        assertEquals("[redacted-email]", node.get("list").get(2).get("deep").asText());
    }

    @Test
    void mergePreservesStoredFieldsAbsentFromUpdate() throws Exception {
        var merged = payloads.mergeJson("{\"a\":1,\"b\":2}", M.readTree("{\"a\":9}"));
        assertEquals(9, merged.get("a").asInt());
        assertEquals(2, merged.get("b").asInt());
    }

    @Test
    void mergeCreatesNewObjectWhenNothingStored() throws Exception {
        var merged = payloads.mergeJson(null, M.readTree("{\"x\":5}"));
        assertEquals(5, merged.get("x").asInt());
    }

    @Test
    void sanitizeJsonStringFallsBackToInputWhenUnparsable() {
        assertEquals("not json", payloads.sanitizeJsonString("not json"));
    }

    @Test
    void sanitizeJsonStringMasksValidJson() {
        String out = payloads.sanitizeJsonString("{\"email\":\"user@example.com\"}");
        assertTrue(out.contains("[redacted-email]"));
        assertFalse(out.contains("user@example.com"));
    }
}
