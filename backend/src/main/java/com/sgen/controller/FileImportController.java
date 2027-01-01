package com.sgen.controller;

import com.sgen.service.UserService;
import com.sgen.service.importing.FileImportJobService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Activity-file import: users upload exports from Strava/Garmin (zip
 * archives, gzipped or plain fit/tcx/gpx). Files land in a temp dir and
 * the job runs in the background — the response is immediate and the
 * client polls status.
 */
@RestController
@RequestMapping("/api/import")
@RequiredArgsConstructor
@Slf4j
public class FileImportController {

    private final FileImportJobService importJobService;
    private final UserService userService;

    @PostMapping(value = "/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> importFiles(Authentication authentication,
                                         @RequestParam("files") List<MultipartFile> files) {
        try {
            Long userId = userService.getUserEntityByUsername(authentication.getName()).getId();
            if (files == null || files.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "No files uploaded"));
            }
            // One temp dir per job — files keep their original names so
            // format detection and result reporting see what the user picked.
            Path jobDir = Files.createTempDirectory("sgen-import-");
            List<Path> tempFiles = new ArrayList<>();
            try {
                for (MultipartFile file : files) {
                    String name = file.getOriginalFilename() != null ? file.getOriginalFilename() : "upload";
                    String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
                    Path target = jobDir.resolve(safe);
                    file.transferTo(target);
                    tempFiles.add(target);
                }
            } catch (IOException e) {
                for (Path p : tempFiles) Files.deleteIfExists(p);
                Files.deleteIfExists(jobDir);
                throw e;
            }
            importJobService.start(userId, authentication.getName(), tempFiles);
            return ResponseEntity.ok(Map.of("state", "RUNNING"));
        } catch (Exception e) {
            log.error("Failed to start file import: {}", e.getMessage(), e);
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Failed to start import: " + e.getMessage()));
        }
    }

    @GetMapping("/files/status")
    public ResponseEntity<?> importStatus(Authentication authentication) {
        Long userId = userService.getUserEntityByUsername(authentication.getName()).getId();
        FileImportJobService.ImportJobStatus job = importJobService.status(userId);
        if (job == null) return ResponseEntity.ok(Map.of("state", "IDLE"));
        return ResponseEntity.ok(Map.of(
                "state", job.state,
                "totalFiles", job.totalFiles,
                "processed", job.processed,
                "imported", job.imported,
                "duplicates", job.duplicates,
                "failed", job.failed,
                "skipped", job.skipped,
                "error", job.error != null ? job.error : "",
                "files", job.outcomes));
    }
}
