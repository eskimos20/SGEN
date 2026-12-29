package com.sgen.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sgen.model.WorkoutTemplate;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.*;

class WorkoutSelectorTest {

    private final WorkoutSelector selector = new WorkoutSelector(new ObjectMapper());

    private WorkoutTemplate template(int tss, int durationMinutes) {
        return WorkoutTemplate.builder()
                .estimatedTSS(tss)
                .durationMinutes(durationMinutes)
                .workoutDoc(new ObjectMapper().createObjectNode())
                .build();
    }

    @Test
    void returnsNullWhenNoWorkoutFitsTheDurationWindow() {
        var workouts = List.of(template(50, 30), template(60, 40));
        assertNull(selector.selectWorkout(workouts, "Threshold", 120, -1, 1.0, new Random(1)));
    }

    @Test
    void defaultMinDurationIsSixtyPercentOfMax() {
        // maxDuration 100 -> implicit min 60. The 50-minute workout must be excluded,
        // the 70-minute one included.
        var tooShort = template(50, 50);
        var fits = template(60, 70);
        var selected = selector.selectWorkout(List.of(tooShort, fits), "Threshold", 100, -1, 1.0, new Random(1));
        assertSame(fits, selected);
    }

    @Test
    void explicitMinDurationOverridesTheDefault() {
        var short40 = template(50, 40);
        // maxDuration 100 (default min 60) but explicit min 30 — the 40-minute workout qualifies.
        var selected = selector.selectWorkout(List.of(short40), "Threshold", 100, 30, 1.0, new Random(1));
        assertSame(short40, selected);
    }

    @Test
    void selectionStaysWithinToleranceOfTargetTss() {
        // Average of 50/100 is 75; tolerance band centers there. The far-outlier
        // at TSS 100 should win less often than chance when many trials run —
        // and crucially, any pick must be within tolerance of the best candidate.
        var close = template(70, 60);
        var exact = template(75, 60);
        var far = template(100, 60);
        int farPicks = 0;
        int trials = 200;
        for (int i = 0; i < trials; i++) {
            var pick = selector.selectWorkout(List.of(close, exact, far), "Threshold", 90, -1, 1.0, new Random(i));
            assertNotNull(pick);
            if (pick == far) farPicks++;
        }
        // targetTSS=75, best diff for exact=0, tolerance=max(0*1.5,5)=5 → only exact (75) qualifies.
        assertEquals(0, farPicks, "workouts outside the tolerance band were selected");
    }

    @Test
    void progressionScaleShiftsTheTarget() {
        // scale 2.0 doubles the target TSS — with average 75 the target becomes 150,
        // so the TSS 100 workout (closest) now dominates the band.
        var low = template(50, 60);
        var high = template(100, 60);
        var pick = selector.selectWorkout(List.of(low, high), "Threshold", 90, -1, 2.0, new Random(1));
        assertSame(high, pick);
    }

    @Test
    void eventTypeMapsRunningToRunEverythingElseToRide() throws Exception {
        var t = template(80, 60);
        var runEvent = selector.buildEvent(t, "Threshold", "2026-10-27", "Running");
        assertEquals("Run", runEvent.get("type").asText());
        assertEquals("Running", runEvent.get("workout_doc").get("sport_type").asText());

        var rideEvent = selector.buildEvent(t, "Threshold", "2026-10-27", "Cycling");
        assertEquals("Ride", rideEvent.get("type").asText());
    }

    @Test
    void eventCarriesDateNameAndCategory() {
        var t = WorkoutTemplate.builder()
                .estimatedTSS(80)
                .durationMinutes(60)
                .workoutDoc(new ObjectMapper().createObjectNode())
                .shortDescription("3x8")
                .build();
        var event = selector.buildEvent(t, "Threshold", "2026-10-27", "Cycling");
        assertEquals("2026-10-27T00:00:00", event.get("start_date_local").asText());
        assertEquals("Threshold TSS80 3x8", event.get("name").asText());
        assertEquals("WORKOUT", event.get("category").asText());
        assertEquals("3x8", event.get("shortDescription").asText());
    }

    @Test
    void eventNameOmitsBlankShortDescription() {
        var t = template(80, 60);
        var event = selector.buildEvent(t, "Threshold", "2026-10-27", "Cycling");
        assertEquals("Threshold TSS80", event.get("name").asText());
        assertFalse(event.has("file_contents"), "no zwo on disk — file_contents must be absent");
    }

    @Test
    void originalWorkoutDocIsNotMutated() {
        var doc = new ObjectMapper().createObjectNode();
        var t = WorkoutTemplate.builder()
                .estimatedTSS(80).durationMinutes(60).workoutDoc(doc).build();
        selector.buildEvent(t, "Threshold", "2026-10-27", "Running");
        assertFalse(doc.has("sport_type"), "the template's own workout_doc was mutated");
    }
}
