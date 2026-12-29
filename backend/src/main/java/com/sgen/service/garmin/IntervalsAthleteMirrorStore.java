package com.sgen.service.garmin;

import com.sgen.repository.IntervalsAthleteMirrorRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * The athlete-profile mirror row — profile plus sport settings, refreshed
 * roughly daily. Writes sanitize before persisting; a write of one kind
 * never clobbers the other.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class IntervalsAthleteMirrorStore {

    private final IntervalsAthleteMirrorRepository athleteMirrorRepository;
    private final MirrorPayloads payloads;

    /** Athlete profile row, or null. kind: "athlete" | "sport-settings". */
    public String findAthleteJson(Long userId, String kind) {
        return athleteMirrorRepository.findByUserId(userId)
                .map(m -> "sport-settings".equals(kind) ? m.getSportSettingsJson() : m.getAthleteJson())
                .filter(s -> s != null && !s.isBlank()).orElse(null);
    }

    /** True when the stored athlete row is fresher than the given age (hours). */
    public boolean athleteMirrorFresh(Long userId, long maxAgeHours) {
        return athleteMirrorRepository.findByUserId(userId)
                .map(m -> m.getUpdatedAt() != null
                        && m.getUpdatedAt().isAfter(java.time.LocalDateTime.now().minusHours(maxAgeHours)))
                .orElse(false);
    }

    public synchronized void saveAthleteProfile(Long userId, String athleteJson, String sportSettingsJson) {
        try {
            var row = athleteMirrorRepository.findByUserId(userId)
                    .orElseGet(() -> com.sgen.entity.IntervalsAthleteMirror.builder().userId(userId).build());
            if (athleteJson != null) row.setAthleteJson(payloads.sanitizeJsonString(athleteJson));
            if (sportSettingsJson != null) row.setSportSettingsJson(payloads.sanitizeJsonString(sportSettingsJson));
            athleteMirrorRepository.save(row);
        } catch (Exception e) {
            log.debug("Mirror persist athlete failed: {}", e.getMessage());
        }
    }
}
