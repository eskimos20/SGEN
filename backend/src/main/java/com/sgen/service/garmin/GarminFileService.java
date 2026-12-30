package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.sgen.entity.GarminFileQueueItem;
import com.sgen.repository.GarminConnectionRepository;
import com.sgen.repository.GarminFileQueueItemRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.buffer.DataBufferLimitException;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.ExchangeStrategies;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import java.time.LocalDateTime;

/**
 * Handles activityFiles push items: queue the callbackURL and fetch the
 * raw file (FIT/TCX/GPX). URL is valid 24h and allows ONE download
 * (HTTP 410 on repeat). Phase 1 stores bytes; FIT parsing is phase 2.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class GarminFileService {

    // FIT files regularly exceed WebFlux's 256KB default in-memory cap.
    private static final int MAX_FILE_BUFFER_BYTES = 16 * 1024 * 1024;

    private static final WebClient FILE_CLIENT = WebClient.builder()
            .exchangeStrategies(ExchangeStrategies.builder()
                    .codecs(codecs -> codecs.defaultCodecs().maxInMemorySize(MAX_FILE_BUFFER_BYTES))
                    .build())
            .build();

    private final com.sgen.repository.UserRepository userRepository;
    private final com.sgen.service.UserLookupService userLookupService;
    private final com.sgen.service.IntervalsActivityOpsService activityOpsService;
    private final GarminFileQueueItemRepository fileQueueRepository;
    private final GarminConnectionRepository connectionRepository;
    private final GarminOAuthService oauthService;
    private final com.sgen.repository.GarminActivityRepository garminActivityRepository;

    public void queue(JsonNode item) {
        String summaryId = item.path("summaryId").asText(null);
        if (summaryId == null || fileQueueRepository.existsBySummaryId(summaryId)) return;
        Long userId = connectionRepository.findByGarminUserId(item.path("userId").asText(null))
                .map(c -> c.getUserId()).orElse(null);
        GarminFileQueueItem q = GarminFileQueueItem.builder()
                .userId(userId)
                .summaryId(summaryId)
                .garminActivityId(item.path("activityId").asLong(0))
                .callbackUrl(item.path("callbackURL").asText(null))
                .fileType(item.path("fileType").asText(null))
                .status("PENDING")
                .urlExpiresAt(LocalDateTime.now().plusHours(23)) // 24h, margin
                .build();
        fileQueueRepository.save(q);
        fetch(q.getId());
    }

    public void fetch(Long queueItemId) {
        GarminFileQueueItem q = fileQueueRepository.findById(queueItemId).orElse(null);
        if (q == null || q.getCallbackUrl() == null) return;
        try {
            // The token inside callbackURL is not a UAT — the call still needs
            // the user's OAuth2 Bearer access token.
            WebClient.RequestHeadersSpec<?> request = FILE_CLIENT.get()
                    .uri(q.getCallbackUrl());
            if (q.getUserId() != null) {
                String token = oauthService.getValidAccessToken(q.getUserId());
                if (token != null) {
                    request = request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
                }
            }
            byte[] bytes = request.retrieve().bodyToMono(byte[].class).block();
            q.setFitBytes(bytes);
            q.setStatus("FETCHED");
            q.setFetchedAt(LocalDateTime.now());
            uploadToIntervals(q, bytes);
        } catch (Exception e) {
            q.setStatus(isPermanentFetchError(e) ? "FAILED_PERMANENT" : "FAILED");
            q.setAttempts(q.getAttempts() + 1);
            q.setLastError(e.getMessage() != null
                    ? e.getMessage().substring(0, Math.min(1000, e.getMessage().length())) : "fetch failed");
            log.warn("Garmin file fetch failed for {}: {}", q.getSummaryId(), e.getMessage());
        }
        fileQueueRepository.save(q);
    }

    /**
     * Errors no retry can fix within the callback URL's 24h lifetime: the
     * in-memory cap is constant, and a 4xx (e.g. 410 once the one-shot URL
     * is spent) repeats identically. 408/429 stay retryable.
     */
    static boolean isPermanentFetchError(Exception e) {
        if (e instanceof DataBufferLimitException) return true;
        if (e instanceof WebClientResponseException w) {
            int code = w.getStatusCode().value();
            return code >= 400 && code < 500 && code != 408 && code != 429;
        }
        return false;
    }

    private void uploadToIntervals(GarminFileQueueItem q, byte[] bytes) {
        if (q.getUserId() == null || bytes == null || bytes.length == 0) return;
        var user = userRepository.findById(q.getUserId()).orElse(null);
        if (user == null || user.getIntervalsApiKey() == null || user.getIntervalsAthleteId() == null
                || Boolean.FALSE.equals(user.getIntervalsEnabled())) {
            // No Intervals creds — stays FETCHED so the sweep retries when
            // (if) the user configures Intervals again.
            q.setLastError("No Intervals credentials — upload postponed");
            return;
        }
        String username = user.getUsername();
        if (username == null) return;
        try {
            String filename = "garmin-activity-" + q.getGarminActivityId()
                    + (q.getFileType() != null ? "." + q.getFileType().toLowerCase() : ".fit");
            JsonNode uploaded = activityOpsService.uploadActivity(username, bytes, filename, null, null);
            q.setStatus("UPLOADED");
            // Remember the upstream id so updates/deletes/gear changes can
            // address the Intervals copy directly.
            String upstreamId = uploaded != null ? uploaded.path("id").asText(null) : null;
            if (upstreamId != null && !upstreamId.isBlank()) {
                garminActivityRepository
                        .findByUserIdAndGarminActivityId(q.getUserId(), q.getGarminActivityId())
                        .ifPresent(a -> {
                            a.setIntervalsActivityId(upstreamId);
                            garminActivityRepository.save(a);
                        });
            }
            log.info("Uploaded Garmin file {} ({} bytes) to Intervals.icu for user {}",
                    q.getSummaryId(), bytes.length, username);
        } catch (Exception e) {
            q.setAttempts(q.getAttempts() + 1);
            q.setLastError("Intervals upload failed: " + (e.getMessage() != null
                    ? e.getMessage().substring(0, Math.min(950, e.getMessage().length())) : "unknown"));
            log.warn("Intervals upload failed for Garmin file {} (user {}): {}",
                    q.getSummaryId(), username, e.getMessage());
        }
    }

    /** Sweep entry point: retry the Intervals upload for a FETCHED queue item. */
    public void retryUpload(Long queueItemId) {
        GarminFileQueueItem q = fileQueueRepository.findById(queueItemId).orElse(null);
        if (q == null || q.getFitBytes() == null) return;
        uploadToIntervals(q, q.getFitBytes());
        fileQueueRepository.save(q);
    }

}
