package com.sgen.service.garmin;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.buffer.DataBufferLimitException;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import static org.junit.jupiter.api.Assertions.*;

class GarminFileServiceTest {

    @Test
    void bufferLimitIsPermanentSinceNoRetryEnlargesIt() {
        assertTrue(GarminFileService.isPermanentFetchError(new DataBufferLimitException("Exceeded limit")));
    }

    @Test
    void goneAndNotFoundArePermanent() {
        assertTrue(GarminFileService.isPermanentFetchError(
                WebClientResponseException.create(410, "Gone", null, null, null)));
        assertTrue(GarminFileService.isPermanentFetchError(
                WebClientResponseException.create(404, "Not Found", null, null, null)));
    }

    @Test
    void rateLimitAndTimeoutStayRetryable() {
        assertFalse(GarminFileService.isPermanentFetchError(
                WebClientResponseException.create(429, "Slow down", null, null, null)));
        assertFalse(GarminFileService.isPermanentFetchError(
                WebClientResponseException.create(408, "Timeout", null, null, null)));
        assertFalse(GarminFileService.isPermanentFetchError(new RuntimeException("network reset")));
    }
}
