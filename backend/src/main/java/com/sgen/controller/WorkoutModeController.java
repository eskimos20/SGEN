package com.sgen.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.sgen.service.WorkoutSessionService;
import com.sgen.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * Workout Mode REST endpoints:
 *   GET    /api/workout/devices           — paired device roster
 *   POST   /api/workout/devices           — remember a device
 *   DELETE /api/workout/devices?address=… — forget (query param:
 *        device.id can contain '/', which Tomcat rejects in a path)
 *   POST   /api/workout/sessions          — upload a finished ride
 */
@RestController
@RequestMapping("/api/workout")
@RequiredArgsConstructor
@PreAuthorize("hasRole('USER')")
@Slf4j
public class WorkoutModeController {

    private final WorkoutSessionService workoutSessionService;
    private final UserRepository userRepository;

    private Long userId(Authentication auth) {
        return userRepository.findByUsername(auth.getName()).orElseThrow().getId();
    }

    @GetMapping("/devices")
    public ResponseEntity<?> devices(Authentication auth) {
        return ResponseEntity.ok(workoutSessionService.listDevices(userId(auth)));
    }

    @PostMapping("/devices")
    public ResponseEntity<?> remember(Authentication auth, @RequestBody JsonNode body) {
        return ResponseEntity.ok(workoutSessionService.remember(userId(auth), body));
    }

    @DeleteMapping("/devices")
    public ResponseEntity<?> forget(Authentication auth, @RequestParam String address) {
        workoutSessionService.forget(userId(auth), address);
        return ResponseEntity.ok(Map.of("ok", true));
    }

    @PostMapping("/sessions")
    public ResponseEntity<?> saveSession(Authentication auth, @RequestBody JsonNode body) {
        try {
            JsonNode uploaded = workoutSessionService.uploadSession(userId(auth), auth.getName(), body);
            return ResponseEntity.ok(Map.of(
                    "uploaded", uploaded != null,
                    "activityId", uploaded != null ? uploaded.path("id").asText("") : ""));
        } catch (Exception e) {
            log.error("Workout session upload failed for {}: {}", auth.getName(), e.getMessage());
            return ResponseEntity.internalServerError()
                    .body(Map.of("message", "Upload failed: " + e.getMessage()));
        }
    }
}
