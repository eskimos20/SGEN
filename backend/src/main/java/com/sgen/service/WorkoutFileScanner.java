package com.sgen.service;

import com.sgen.model.WorkoutTemplate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Scans a workout library directory ({category}/*​.zwo) into templates.
 * Shared by the built-in library service and the per-user custom workout
 * service, which previously carried two copies of the nested scan loop.
 * The per-file hook lets callers enrich templates (the custom service
 * reads its .json metadata sidecar there) without owning the iteration.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class WorkoutFileScanner {

    private final ZwoParser zwoParser;

    /** Parse every .zwo under the category directories of basePath into
     *  categoryName -> templates. Missing/unparseable files are skipped. */
    public void scanInto(Path basePath, Map<String, List<WorkoutTemplate>> out,
                         BiConsumer<Path, WorkoutTemplate> perFile) {
        try (Stream<Path> categories = Files.list(basePath)) {
            for (Path categoryDir : categories.filter(Files::isDirectory).collect(Collectors.toList())) {
                String categoryName = categoryDir.getFileName().toString();
                List<WorkoutTemplate> workouts = new ArrayList<>();
                try (Stream<Path> files = Files.list(categoryDir)) {
                    for (Path file : files.filter(p -> p.toString().toLowerCase().endsWith(".zwo"))
                            .collect(Collectors.toList())) {
                        try {
                            WorkoutTemplate w = zwoParser.parse(file, categoryName);
                            if (w != null) {
                                if (perFile != null) perFile.accept(file, w);
                                workouts.add(w);
                            }
                        } catch (Exception e) {
                            log.debug("Failed to parse {}: {}", file.getFileName(), e.getMessage());
                        }
                    }
                }
                if (!workouts.isEmpty()) {
                    out.put(categoryName, workouts);
                }
            }
        } catch (Exception e) {
            log.error("Failed to scan workout library at {}: {}", basePath, e.getMessage());
        }
    }
}
