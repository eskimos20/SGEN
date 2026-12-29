package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sgen.entity.IntervalsActivity;
import com.sgen.repository.GarminActivityRepository;
import com.sgen.repository.IntervalsActivityRepository;
import com.sgen.repository.IntervalsActivityStreamsRepository;
import com.sgen.repository.UserDailyLoadRepository;
import com.sgen.service.IntervalsApiClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;

import java.time.LocalDate;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class IntervalsMirrorServiceTest {

    private static final ObjectMapper M = new ObjectMapper();
    private static final Long UID = 7L;

    private IntervalsActivityRepository activityRepository;
    private FitnessModelService fitnessModelService;
    private IntervalsMirrorService mirror;

    @BeforeEach
    void setUp() {
        activityRepository = mock(IntervalsActivityRepository.class);
        fitnessModelService = mock(FitnessModelService.class);
        mirror = new IntervalsMirrorService(
                activityRepository,
                mock(IntervalsActivityStreamsRepository.class),
                mock(GarminActivityRepository.class),
                mock(UserDailyLoadRepository.class),
                M,
                mock(ApplicationEventPublisher.class),
                fitnessModelService,
                mock(IntervalsApiClient.class),
                new MirrorPayloads(M),
                mock(IntervalsWellnessMirror.class),
                mock(IntervalsEventMirror.class));
    }

    private String fullPayload() {
        return "{\"id\":\"i1\",\"start_date_local\":\"2026-10-27T07:30:00\",\"moving_time\":3600,"
                + "\"icu_training_load\":95.0,\"type\":\"Ride\",\"name\":\"Morning ride\"}";
    }

    @Test
    void createsRowWhenMissing() throws Exception {
        when(activityRepository.findByUserIdAndActivityId(UID, "i1")).thenReturn(Optional.empty());

        mirror.mergeActivityPayload(UID, M.readTree(fullPayload()));

        var captor = ArgumentCaptor.forClass(IntervalsActivity.class);
        verify(activityRepository).save(captor.capture());
        var row = captor.getValue();
        assertEquals("i1", row.getActivityId());
        assertEquals(3600, row.getMovingTimeS());
        assertEquals(95.0, row.getTrainingLoad());
        assertEquals("Ride", row.getActivityType());
        assertNotNull(row.getStartDateLocal());
    }

    @Test
    void partialUpdateNeverWipesStoredFields() throws Exception {
        // Stored row carries the full payload; the incoming doc is a fields-limited
        // shell (only icu_training_load changed upstream).
        var stored = IntervalsActivity.builder()
                .id(3L).userId(UID).activityId("i1")
                .payloadJson(fullPayload())
                .build();
        when(activityRepository.findByUserIdAndActivityId(UID, "i1")).thenReturn(Optional.of(stored));

        mirror.mergeActivityPayload(UID, M.readTree(
                "{\"id\":\"i1\",\"icu_training_load\":100.0}"));

        var captor = ArgumentCaptor.forClass(IntervalsActivity.class);
        verify(activityRepository).save(captor.capture());
        var payload = M.readTree(captor.getValue().getPayloadJson());
        assertEquals(100.0, payload.get("icu_training_load").asDouble(), "update not applied");
        assertEquals("Morning ride", payload.get("name").asText(), "stripped update wiped stored name");
        assertEquals(3600, payload.get("moving_time").asInt(), "stripped update wiped moving_time");
    }

    @Test
    void identicalMergeSkipsWriteAndDailyLoadRecompute() throws Exception {
        var stored = IntervalsActivity.builder()
                .id(3L).userId(UID).activityId("i1")
                .payloadJson(fullPayload())
                .build();
        when(activityRepository.findByUserIdAndActivityId(UID, "i1")).thenReturn(Optional.of(stored));

        // Same values, just re-fetched — nothing changed.
        mirror.mergeActivityPayload(UID, M.readTree(fullPayload()));

        verify(activityRepository, never()).save(any());
        verify(fitnessModelService, never()).recordIntervalsLoadForDate(anyLong(), any());
    }

    @Test
    void changedPayloadTriggersDailyLoadForThatDay() throws Exception {
        var stored = IntervalsActivity.builder()
                .id(3L).userId(UID).activityId("i1")
                .payloadJson(fullPayload())
                .build();
        when(activityRepository.findByUserIdAndActivityId(UID, "i1")).thenReturn(Optional.of(stored));

        mirror.mergeActivityPayload(UID, M.readTree(
                "{\"id\":\"i1\",\"icu_training_load\":101.0}"));

        verify(fitnessModelService).recordIntervalsLoadForDate(UID, LocalDate.of(2026, 10, 27));
    }

    @Test
    void blankIdIsIgnored() throws Exception {
        mirror.mergeActivityPayload(UID, M.readTree("{\"name\":\"no id\"}"));
        verify(activityRepository, never()).save(any());
    }

    @Test
    void restrictedShellIsIgnored() throws Exception {
        // Protected sources (GARMIN_CONNECT/STRAVA) return stripped shells with
        // no name or type — ingesting them would poison the mirror.
        mirror.mergeActivityPayload(UID, M.readTree(
                "{\"id\":\"i1\",\"source\":\"GARMIN_CONNECT\",\"name\":\"\",\"type\":\"\"}"));
        verify(activityRepository, never()).save(any());
    }

    @Test
    void protectedSourceWithRealContentIsNotRestricted() throws Exception {
        // Same source but with actual name/type — a real payload, not a shell.
        mirror.mergeActivityPayload(UID, M.readTree(
                "{\"id\":\"i1\",\"source\":\"GARMIN_CONNECT\",\"name\":\"Ride\",\"type\":\"Ride\","
                        + "\"start_date_local\":\"2026-10-27T07:30:00\"}"));
        verify(activityRepository).save(any());
    }
}
