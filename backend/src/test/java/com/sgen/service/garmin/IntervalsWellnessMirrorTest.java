package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sgen.entity.IntervalsWellness;
import com.sgen.repository.IntervalsWellnessRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class IntervalsWellnessMirrorTest {

    private static final ObjectMapper M = new ObjectMapper();
    private static final Long UID = 7L;

    private IntervalsWellnessRepository repo;
    private IntervalsWellnessMirror mirror;

    @BeforeEach
    void setUp() {
        repo = mock(IntervalsWellnessRepository.class);
        mirror = new IntervalsWellnessMirror(repo, new MirrorPayloads(M), M);
    }

    @Test
    void strippedUpstreamPayloadNeverWipesStoredFields() throws Exception {
        // Stored row already carries hrv and sleep; the incoming shell only has weight.
        var stored = IntervalsWellness.builder()
                .userId(UID).wellnessDate(LocalDate.of(2026, 10, 27))
                .payloadJson("{\"id\":\"2026-10-27\",\"hrv\":85,\"sleepSecs\":28000}")
                .build();
        when(repo.findByUserIdAndWellnessDateIn(eq(UID), any())).thenReturn(List.of(stored));

        mirror.saveWellness(UID, M.readTree("[{\"id\":\"2026-10-27\",\"weight\":72.5}]"));

        var captor = ArgumentCaptor.forClass(IntervalsWellness.class);
        verify(repo).save(captor.capture());
        var payload = M.readTree(captor.getValue().getPayloadJson());
        assertEquals(72.5, payload.get("weight").asDouble());
        assertEquals(85, payload.get("hrv").asInt(), "stripped update wiped stored hrv");
        assertEquals(28000, payload.get("sleepSecs").asInt(), "stripped update wiped stored sleep");
    }

    @Test
    void batchFetchIsSingleQueryRegardlessOfRowCount() throws Exception {
        when(repo.findByUserIdAndWellnessDateIn(eq(UID), any())).thenReturn(List.of());
        var rows = new StringBuilder("[");
        for (int i = 1; i <= 20; i++) {
            if (i > 1) rows.append(',');
            rows.append("{\"id\":\"2026-10-").append(String.format("%02d", i)).append("\",\"weight\":70}");
        }
        rows.append(']');

        mirror.saveWellness(UID, M.readTree(rows.toString()));

        // One batched read for twenty rows — a per-row lookup would be an N+1.
        verify(repo, times(1)).findByUserIdAndWellnessDateIn(eq(UID), any());
    }

    @Test
    void rowsWithShortIdsAreSkipped() throws Exception {
        mirror.saveWellness(UID, M.readTree("[{\"id\":\"abc\"}]"));
        verify(repo, never()).save(any());
    }
}
