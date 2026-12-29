package com.sgen.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sgen.model.WorkoutTemplate;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@Slf4j
@RequiredArgsConstructor
public class WorkoutLibraryService {

    private final WorkoutSelector workoutSelector;
    private final ObjectMapper objectMapper;
    private final WorkoutFileScanner workoutFileScanner;

    @Value("${workout.library.path:./workout-library}")
    private String workoutLibraryPath;

    private final Map<String, List<WorkoutTemplate>> workoutLibrary = new HashMap<>();
    private boolean libraryLoaded = false;

    private static final List<String> ALL_CATEGORIES = Arrays.asList(
            "Endurance", "Tempo", "SweetSpot", "Threshold", "VO2Max", "Anaerobic", "Sprint");

    @PostConstruct
    public void init() {
        loadWorkoutLibrary();
    }

    public Map<String, Integer> getLibraryStats() {
        Map<String, Integer> stats = new HashMap<>();
        for (Map.Entry<String, List<WorkoutTemplate>> entry : workoutLibrary.entrySet()) {
            stats.put(entry.getKey(), entry.getValue().size());
        }
        return stats;
    }

    public String getWorkoutDescription(String originalFileName) {
        if (originalFileName == null || originalFileName.isEmpty()) return null;
        for (List<WorkoutTemplate> workouts : workoutLibrary.values()) {
            for (WorkoutTemplate workout : workouts) {
                if (originalFileName.equals(workout.getOriginalFileName())) {
                    return workout.getShortDescription();
                }
            }
        }
        return null;
    }

    public ObjectNode selectWorkoutByTSS(String category, String date, int maxDuration,
                                          int minDurationParam, double progressionScale, String activityType) {
        if (!libraryLoaded) loadWorkoutLibrary();

        String normalizedCategory = WorkoutFiltering.normalizeCategory(category);
        List<WorkoutTemplate> categoryWorkouts = workoutLibrary.get(normalizedCategory);
        if (categoryWorkouts == null || categoryWorkouts.isEmpty()) return null;

        WorkoutTemplate selected = workoutSelector.selectWorkout(categoryWorkouts, normalizedCategory,
                maxDuration, minDurationParam, progressionScale, ThreadLocalRandom.current());
        if (selected == null) return null;

        ObjectNode event = workoutSelector.buildEvent(selected, normalizedCategory, date, activityType);

        return event;
    }

    public List<Map<String, Object>> searchWorkoutLibrary(List<String> categories, Integer minTss, Integer maxTss,
                                                           String sportType, Integer minDuration, Integer maxDuration,
                                                           String sortBy, String sortOrder) throws Exception {
        // Ensure library is loaded from cache (not disk on every search)
        if (!libraryLoaded) {
            loadWorkoutLibrary();
        }

        List<Map<String, Object>> workouts = new ArrayList<>();
        List<String> toSearch = categories.isEmpty() ? ALL_CATEGORIES : categories;

        // Use in-memory cache instead of reading from disk
        for (String categoryName : toSearch) {
            List<WorkoutTemplate> categoryWorkouts = workoutLibrary.get(categoryName);
            if (categoryWorkouts == null || categoryWorkouts.isEmpty()) continue;

            for (WorkoutTemplate w : categoryWorkouts) {
                if (!WorkoutFiltering.matchesFilters(w, minTss, maxTss, sportType, minDuration, maxDuration)) continue;

                Map<String, Object> info = new HashMap<>();
                // Build filename from originalFileName
                String filename = w.getOriginalFileName() + ".zwo";
                info.put("filename", filename);
                info.put("category", categoryName);
                info.put("name", w.getGeneratedName());
                info.put("tss", w.getEstimatedTSS());
                info.put("duration", w.getDurationMinutes());
                info.put("description", w.getDescription());
                info.put("workout_doc", w.getWorkoutDoc());
                info.put("sportType", w.getSportType());
                // zwoContent loaded on demand when scheduling, not on search
                info.put("zwoFilePath", w.getZwoFilePath());
                info.put("source", "library");
                info.put("shortDescription", w.getShortDescription());

                workouts.add(info);
            }
        }
        WorkoutFiltering.sortWorkouts(workouts, sortBy, sortOrder);
        return workouts;
    }

    private void loadWorkoutLibrary() {
        log.info("Loading workout library from: {}", workoutLibraryPath);
        long start = System.currentTimeMillis();
        int total = 0;
        Path path = Paths.get(workoutLibraryPath);
        if (!Files.exists(path)) { log.warn("Workout library path does not exist: {}", workoutLibraryPath); libraryLoaded = true; return; }

        workoutFileScanner.scanInto(path, workoutLibrary, null);
        total = workoutLibrary.values().stream().mapToInt(List::size).sum();

        libraryLoaded = true;
        log.info("Workout library loaded: {} workouts in {}ms", total, System.currentTimeMillis() - start);
    }
    public String getZwoContent(String zwoFilePath, String sportType) throws Exception {
        if (zwoFilePath == null || zwoFilePath.isEmpty()) {
            throw new IllegalArgumentException("ZWO file path is required");
        }
        
        String zwoContent = Files.readString(Path.of(zwoFilePath));
        
        // Adjust sport type if needed
        if ("Running".equalsIgnoreCase(sportType) || "run".equalsIgnoreCase(sportType)) {
            zwoContent = zwoContent.replace("<sportType>bike</sportType>", "<sportType>run</sportType>");
        }
        
        return zwoContent;
    }
}
