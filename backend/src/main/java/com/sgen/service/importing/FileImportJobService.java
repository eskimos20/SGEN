package com.sgen.service.importing;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Runs file imports on a dedicated single-thread executor — an export zip
 * can hold hundreds of activities and each upstream upload is rate-limited,
 * so the HTTP request must return immediately. Status is in-memory: a
 * restart simply means the user re-uploads.
 */
@Service
@Slf4j
public class FileImportJobService {

    private final FileImportService importService;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "file-import");
        t.setDaemon(true);
        return t;
    });

    private final Map<Long, ImportJobStatus> jobs = new ConcurrentHashMap<>();

    public FileImportJobService(FileImportService importService) {
        this.importService = importService;
    }

    public static class ImportJobStatus {
        public volatile String state = "RUNNING";
        public volatile int totalFiles;
        public volatile int processed;
        public volatile int imported;
        public volatile int duplicates;
        public volatile int failed;
        public volatile int skipped;
        public volatile String error;
        public final List<FileImportService.FileOutcome> outcomes =
                new java.util.concurrent.CopyOnWriteArrayList<>();
    }

    public ImportJobStatus start(Long userId, String username, List<Path> tempFiles) {
        ImportJobStatus job = new ImportJobStatus();
        jobs.put(userId, job);
        executor.submit(() -> runJob(userId, username, tempFiles, job));
        return job;
    }

    public ImportJobStatus status(Long userId) {
        return jobs.get(userId);
    }

    private void runJob(Long userId, String username, List<Path> tempFiles, ImportJobStatus job) {
        try {
            // Expand every upload into its activity files first so the total
            // is honest before processing starts.
            List<ArchiveExpander.ImportFile> files = new java.util.ArrayList<>();
            for (Path temp : tempFiles) {
                try {
                    files.addAll(ArchiveExpander.expand(temp.getFileName().toString(), Files.readAllBytes(temp)));
                } catch (Exception e) {
                    job.skipped++;
                    job.outcomes.add(FileImportService.FileOutcome.skipped(
                            temp.getFileName().toString(), e.getMessage()));
                }
            }
            job.totalFiles = files.size();
            log.info("File import for user {}: {} activity files from {} uploads", userId, files.size(), tempFiles.size());

            for (ArchiveExpander.ImportFile file : files) {
                try {
                    FileImportService.ImportResult result =
                            importService.importOne(userId, file.filename(), file.bytes());
                    FileImportService.FileOutcome outcome = result.outcome();
                    job.outcomes.add(outcome);
                    switch (outcome.status()) {
                        case "imported" -> job.imported++;
                        case "duplicate" -> job.duplicates++;
                        case "skipped" -> job.skipped++;
                        default -> job.failed++;
                    }
                    if (result.upload() != null) {
                        importService.uploadUpstream(username, result.upload());
                    }
                } catch (Exception e) {
                    job.failed++;
                    job.outcomes.add(FileImportService.FileOutcome.failed(file.filename(), e.getMessage()));
                    log.warn("Import of {} failed for user {}: {}", file.filename(), userId, e.getMessage());
                }
                job.processed++;
            }

            if (job.imported > 0) {
                try {
                    importService.rebuildLoads(userId);
                } catch (Exception e) {
                    log.warn("Load rebuild after import failed for user {}: {}", userId, e.getMessage());
                }
            }
            job.state = "DONE";
        } catch (Exception e) {
            job.state = "ERROR";
            job.error = e.getMessage();
            log.error("File import job failed for user {}", userId, e);
        } finally {
            for (Path temp : tempFiles) {
                try {
                    Files.deleteIfExists(temp);
                } catch (IOException e) {
                    log.debug("Temp file cleanup failed for {}: {}", temp, e.getMessage());
                }
            }
            if (!tempFiles.isEmpty() && tempFiles.get(0).getParent() != null) {
                try {
                    Files.deleteIfExists(tempFiles.get(0).getParent());
                } catch (IOException e) {
                    log.debug("Temp dir cleanup failed: {}", e.getMessage());
                }
            }
        }
    }
}
