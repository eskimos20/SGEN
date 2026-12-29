package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sgen.entity.IntervalsEvent;
import com.sgen.repository.IntervalsEventRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class IntervalsEventMirrorTest {

    private static final ObjectMapper M = new ObjectMapper();
    private static final Long UID = 7L;

    private IntervalsEventRepository repo;
    private IntervalsEventMirror mirror;

    @BeforeEach
    void setUp() {
        repo = mock(IntervalsEventRepository.class);
        mirror = new IntervalsEventMirror(repo, new MirrorPayloads(M), M);
    }

    private JsonNode events(String json) throws Exception {
        return M.readTree(json);
    }

    private IntervalsEvent localRow(String eventId, String payloadJson) {
        return IntervalsEvent.builder()
                .id(1L).userId(UID).eventId(eventId)
                .payloadJson(payloadJson)
                .startDateLocal(LocalDateTime.of(2026, 10, 27, 6, 0))
                .category("WORKOUT")
                .build();
    }

    @Test
    void newUpstreamEventIsPersisted() throws Exception {
        when(repo.findByUserIdAndEventIdIn(eq(UID), any())).thenReturn(List.of());
        when(repo.findByUserId(UID)).thenReturn(List.of());

        mirror.saveEvents(UID, events("[{\"id\":\"100\",\"start_date_local\":\"2026-10-27T06:00:00\",\"category\":\"WORKOUT\",\"name\":\"Test\"}]"));

        var captor = ArgumentCaptor.forClass(IntervalsEvent.class);
        verify(repo).save(captor.capture());
        var saved = captor.getValue();
        assertEquals("100", saved.getEventId());
        assertEquals(LocalDateTime.of(2026, 10, 27, 6, 0), saved.getStartDateLocal());
        assertEquals("WORKOUT", saved.getCategory());
        assertTrue(saved.getPayloadJson().contains("Test"));
    }

    @Test
    void upstreamCopyMergesIntoLocalNegativeIdRowInsteadOfDuplicating() throws Exception {
        // Local row: negative id, linked to upstream id 555.
        var local = localRow("-3", "{\"id\":-3,\"sgen_local\":true,\"sgen_intervals_id\":555,\"name\":\"Local name\"}");
        when(repo.findByUserIdAndEventIdIn(eq(UID), any())).thenReturn(List.of());
        when(repo.findByUserId(UID)).thenReturn(List.of(local));
        when(repo.findByUserIdAndEventId(UID, "555")).thenReturn(Optional.empty());

        // Upstream sends the copy of our event under its own id 555, renamed upstream.
        mirror.saveEvents(UID, events("[{\"id\":\"555\",\"start_date_local\":\"2026-10-27T06:00:00\",\"category\":\"WORKOUT\",\"name\":\"Renamed upstream\"}]"));

        var captor = ArgumentCaptor.forClass(IntervalsEvent.class);
        verify(repo).save(captor.capture());
        var saved = captor.getValue();
        // The negative local id stays authoritative — no row keyed "555" is ever written.
        assertEquals("-3", saved.getEventId());
        var payload = M.readTree(saved.getPayloadJson());
        assertEquals("Renamed upstream", payload.get("name").asText());
        assertTrue(payload.get("sgen_local").asBoolean());
        assertEquals(555, payload.get("sgen_intervals_id").asLong());
        // Upstream id must not overwrite the local id inside the payload.
        assertEquals(-3, payload.get("id").asInt());
    }

    @Test
    void legacyDuplicateRowKeyedByUpstreamIdIsDeletedOnMerge() throws Exception {
        var local = localRow("-3", "{\"id\":-3,\"sgen_local\":true,\"sgen_intervals_id\":555}");
        var legacyDup = IntervalsEvent.builder().id(99L).userId(UID).eventId("555").payloadJson("{}").build();
        when(repo.findByUserIdAndEventIdIn(eq(UID), any())).thenReturn(List.of());
        when(repo.findByUserId(UID)).thenReturn(List.of(local));
        when(repo.findByUserIdAndEventId(UID, "555")).thenReturn(Optional.of(legacyDup));

        mirror.saveEvents(UID, events("[{\"id\":\"555\",\"start_date_local\":\"2026-10-27T06:00:00\",\"category\":\"WORKOUT\"}]"));

        verify(repo).delete(legacyDup);
    }

    @Test
    void pruneDeletesRowsAbsentFromKeepIds() {
        var stale = localRow("200", "{}");
        when(repo.findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(eq(UID), any(), any()))
                .thenReturn(List.of(stale));

        mirror.pruneEvents(UID, LocalDateTime.of(2026, 1, 1, 0, 0), LocalDateTime.of(2026, 12, 31, 0, 0), Set.of("999"));

        verify(repo).delete(stale);
    }

    @Test
    void pruneKeepsRowsPresentInKeepIds() {
        var row = localRow("200", "{}");
        when(repo.findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(eq(UID), any(), any()))
                .thenReturn(List.of(row));

        mirror.pruneEvents(UID, LocalDateTime.of(2026, 1, 1, 0, 0), LocalDateTime.of(2026, 12, 31, 0, 0), Set.of("200"));

        verify(repo, never()).delete(any(IntervalsEvent.class));
    }

    @Test
    void pruneNeverDeletesNegativeIdLocalEvents() {
        var local = localRow("-5", "{}");
        when(repo.findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(eq(UID), any(), any()))
                .thenReturn(List.of(local));

        mirror.pruneEvents(UID, LocalDateTime.of(2026, 1, 1, 0, 0), LocalDateTime.of(2026, 12, 31, 0, 0), Set.of());

        verify(repo, never()).delete(any(IntervalsEvent.class));
    }

    @Test
    void pruneNeverDeletesRowsMarkedSgenLocal() {
        var local = localRow("300", "{\"sgen_local\":true}");
        when(repo.findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(eq(UID), any(), any()))
                .thenReturn(List.of(local));

        mirror.pruneEvents(UID, LocalDateTime.of(2026, 1, 1, 0, 0), LocalDateTime.of(2026, 12, 31, 0, 0), Set.of());

        verify(repo, never()).delete(any(IntervalsEvent.class));
    }

    @Test
    void saveEventsSkipsBlankAndNonArrayInput() {
        mirror.saveEvents(UID, null);
        verify(repo, never()).save(any());
    }
}
