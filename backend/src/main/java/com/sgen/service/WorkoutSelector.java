package com.sgen.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sgen.model.WorkoutTemplate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Random;
import java.util.stream.Collectors;

/**
 * Shared TSS-based workout selection and calendar-event building —
 * the algorithm the library and the per-user custom workout services
 * previously each carried a copy of. Selection: filter by duration,
 * target the category-average TSS scaled by progression, pick randomly
 * among the closest candidates within tolerance.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class WorkoutSelector {

    private final ObjectMapper objectMapper;

    /** Duration-filtered, TSS-scaled random pick. Null when nothing fits. */
    public WorkoutTemplate selectWorkout(List<WorkoutTemplate> categoryWorkouts, String normalizedCategory,
                                         int maxDuration, int minDurationParam, double progressionScale,
                                         Random random) {
        final int minDuration = minDurationParam >= 0 ? minDurationParam : (int) (maxDuration * 0.60);
        List<WorkoutTemplate> validWorkouts = categoryWorkouts.stream()
                .filter(w -> w.getDurationMinutes() >= minDuration && w.getDurationMinutes() <= maxDuration)
                .collect(Collectors.toList());

        if (validWorkouts.isEmpty()) {
            log.warn("No valid workouts for {} with duration {}-{}", normalizedCategory, minDuration, maxDuration);
            return null;
        }

        double avgTSS = validWorkouts.stream().mapToInt(WorkoutTemplate::getEstimatedTSS).average().orElse(50.0);
        double targetTSS = avgTSS * progressionScale;

        validWorkouts.sort((a, b) -> Double.compare(
                Math.abs(a.getEstimatedTSS() - targetTSS),
                Math.abs(b.getEstimatedTSS() - targetTSS)));

        double bestDiff = Math.abs(validWorkouts.get(0).getEstimatedTSS() - targetTSS);
        double tolerance = Math.max(bestDiff * 1.5, 5);
        List<WorkoutTemplate> closest = validWorkouts.stream()
                .filter(w -> Math.abs(w.getEstimatedTSS() - targetTSS) <= tolerance)
                .collect(Collectors.toList());

        return closest.get(random.nextInt(closest.size()));
    }

    /** Calendar event payload for a selected workout — the .zwo is
     *  embedded as file_contents so Intervals renders the workout, and
     *  running events get the sport tag swapped in both the doc and
     *  the XML. */
    public ObjectNode buildEvent(WorkoutTemplate selected, String normalizedCategory,
                                 String date, String activityType) {
        String workoutName = (selected.getShortDescription() != null && !selected.getShortDescription().isBlank())
                ? String.format("%s TSS%d %s", normalizedCategory, selected.getEstimatedTSS(), selected.getShortDescription())
                : String.format("%s TSS%d", normalizedCategory, selected.getEstimatedTSS());

        ObjectNode event = objectMapper.createObjectNode();
        event.put("start_date_local", date + "T00:00:00");
        event.put("name", workoutName);
        event.put("description", selected.getDescription());
        event.put("type", "Running".equals(activityType) ? "Run" : "Ride");
        event.put("category", "WORKOUT");
        event.put("originalFileName", selected.getOriginalFileName());

        ObjectNode workoutDoc = (ObjectNode) selected.getWorkoutDoc().deepCopy();
        workoutDoc.put("sport_type", activityType);
        event.set("workout_doc", workoutDoc);

        if (selected.getShortDescription() != null) {
            event.put("shortDescription", selected.getShortDescription());
        }

        String zwoFilePath = selected.getZwoFilePath();
        if (zwoFilePath != null) {
            try {
                String zwoContent = Files.readString(Path.of(zwoFilePath));
                if ("Running".equals(activityType)) {
                    zwoContent = zwoContent.replace("<sportType>bike</sportType>", "<sportType>run</sportType>");
                }
                event.put("file_contents", zwoContent);
                event.put("filename", normalizedCategory + "_TSS_" + selected.getEstimatedTSS() + ".zwo");
            } catch (Exception e) {
                log.warn("Failed to read ZWO file {}: {}", zwoFilePath, e.getMessage());
            }
        }

        return event;
    }
}
