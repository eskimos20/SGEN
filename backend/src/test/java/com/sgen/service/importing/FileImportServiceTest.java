package com.sgen.service.importing;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sgen.entity.GarminActivity;
import com.sgen.entity.IntervalsActivity;
import com.sgen.repository.GarminActivityIntervalRepository;
import com.sgen.repository.GarminActivityRepository;
import com.sgen.repository.GarminActivityStreamsRepository;
import com.sgen.repository.IntervalsActivityRepository;
import com.sgen.service.IntervalsActivityOpsService;
import com.sgen.service.garmin.FitnessModelService;
import com.sgen.service.garmin.IntervalDetectionService;
import com.sgen.service.garmin.TrainingLoadCalculator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class FileImportServiceTest {

    private static final Long UID = 7L;
    // 2026-10-27T07:30:00Z — TCX timestamps are UTC.
    private static final long START_EPOCH = Instant.parse("2026-10-27T07:30:00Z").getEpochSecond();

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
                    <HeartRateBpm><Value>120</Value></HeartRateBpm>
                  </Trackpoint>
                  <Trackpoint>
                    <Time>2026-10-27T07:30:01.000Z</Time>
                    <HeartRateBpm><Value>125</Value></HeartRateBpm>
                  </Trackpoint>
                </Track>
              </Lap>
            </Activity>
          </Activities>
        </TrainingCenterDatabase>
        """;

    private GarminActivityRepository activityRepository;
    private IntervalsActivityRepository mirrorRepository;
    private FileImportService service;

    @BeforeEach
    void setUp() {
        activityRepository = mock(GarminActivityRepository.class);
        mirrorRepository = mock(IntervalsActivityRepository.class);
        service = new FileImportService(
                activityRepository,
                mock(GarminActivityStreamsRepository.class),
                mirrorRepository,
                mock(GarminActivityIntervalRepository.class),
                mock(TrainingLoadCalculator.class),
                mock(IntervalDetectionService.class),
                mock(FitnessModelService.class),
                mock(IntervalsActivityOpsService.class),
                new ObjectMapper());
        lenient().when(activityRepository.findByUserIdAndStartTimeBetween(any(), any(), any()))
                .thenReturn(List.of());
        lenient().when(activityRepository.findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalAsc(any(), any(), any()))
                .thenReturn(List.of());
        lenient().when(activityRepository.findBySummaryId(any())).thenReturn(Optional.empty());
        lenient().when(activityRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(activityRepository.findTop1ByUserIdAndStartTimeOffsetIsNotNullOrderByStartTimeDesc(any()))
                .thenReturn(Optional.empty());
        lenient().when(mirrorRepository.findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalDesc(any(), any(), any()))
                .thenReturn(List.of());
    }

    /** Regression: the garmin-table check must compare UTC epochs. The old
     *  wall-time comparison never matched outside UTC, so push activities
     *  were re-imported as duplicates. */
    @Test
    void duplicateWhenGarminRowSharesEpoch() {
        when(activityRepository.findByUserIdAndStartTimeBetween(UID, START_EPOCH - 180, START_EPOCH + 180))
                .thenReturn(List.of(GarminActivity.builder().build()));

        FileImportService.ImportResult result = service.importOne(UID, "ride.tcx", TCX.getBytes());

        assertEquals("duplicate", result.outcome().status());
        assertNull(result.upload(), "duplicates must not upload upstream");
        verify(activityRepository, never()).save(any());
    }

    /** Mirror rows only carry local wall time — the file epoch must be
     *  shifted by the user's own offset before the comparison. */
    @Test
    void duplicateWhenMirrorRowMatchesAfterOffsetShift() {
        GarminActivity recent = GarminActivity.builder().startTimeOffset(3600).build();
        when(activityRepository.findTop1ByUserIdAndStartTimeOffsetIsNotNullOrderByStartTimeDesc(UID))
                .thenReturn(Optional.of(recent));
        // 07:30 UTC + 1h = 08:30 local wall time.
        LocalDateTime localStart = LocalDateTime.of(2026, 10, 27, 8, 30);
        when(mirrorRepository.findByUserIdAndStartDateLocalBetweenOrderByStartDateLocalDesc(
                eq(UID), eq(localStart.minusMinutes(3)), eq(localStart.plusMinutes(3))))
                .thenReturn(List.of(new IntervalsActivity()));

        FileImportService.ImportResult result = service.importOne(UID, "ride.tcx", TCX.getBytes());

        assertEquals("duplicate", result.outcome().status());
        verify(activityRepository, never()).save(any());
    }

    @Test
    void importsWhenNoDuplicateExists() {
        FileImportService.ImportResult result = service.importOne(UID, "ride.tcx", TCX.getBytes());

        assertEquals("imported", result.outcome().status());
        assertNotNull(result.upload(), "imported files upload upstream after commit");
    }

    /** Regression: imported rows must store the local wall time (like push
     *  rows), not the UTC wall time — otherwise sessions land an hour off
     *  and near-midnight ones on the wrong day. */
    @Test
    void storesLocalWallTimeAndOffset() {
        GarminActivity recent = GarminActivity.builder().startTimeOffset(3600).build();
        when(activityRepository.findTop1ByUserIdAndStartTimeOffsetIsNotNullOrderByStartTimeDesc(UID))
                .thenReturn(Optional.of(recent));

        service.importOne(UID, "ride.tcx", TCX.getBytes());

        ArgumentCaptor<GarminActivity> captor = ArgumentCaptor.forClass(GarminActivity.class);
        verify(activityRepository, atLeastOnce()).save(captor.capture());
        GarminActivity saved = captor.getValue();
        assertEquals(START_EPOCH, saved.getStartTime());
        assertEquals(3600, saved.getStartTimeOffset());
        assertEquals(LocalDateTime.of(2026, 10, 27, 8, 30), saved.getStartDateLocal());
    }
}
