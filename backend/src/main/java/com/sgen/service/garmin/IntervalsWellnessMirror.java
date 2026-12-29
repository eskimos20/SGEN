package com.sgen.service.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sgen.entity.IntervalsWellness;
import com.sgen.repository.IntervalsWellnessRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Wellness rows of the mirror: ingest (array or pre-mapped rows), the
 * column projection the fitness model reads, and the served payload shape.
 * Upserts merge into stored payloads so a stripped upstream response can
 * never wipe fields — safe to re-run.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class IntervalsWellnessMirror {

    private final IntervalsWellnessRepository wellnessRepository;
    private final MirrorPayloads payloads;
    private final ObjectMapper objectMapper;

    /** Persist every row of an Intervals wellness array (id = ISO date). */
    public void saveWellness(Long userId, JsonNode wellness) {
        if (wellness == null || !wellness.isArray() || wellness.isEmpty()) return;
        var existing = existingWellness(userId, wellness);
        for (JsonNode w : wellness) {
            saveWellnessNode(userId, w, existing);
        }
    }

    /** One query for all rows the batch may already have stored. */
    private java.util.Map<java.time.LocalDate, IntervalsWellness> existingWellness(Long userId, JsonNode wellnessArray) {
        var dates = new java.util.ArrayList<java.time.LocalDate>();
        for (JsonNode w : wellnessArray) {
            String id = w.path("id").asText("");
            if (id.length() >= 10) dates.add(java.time.LocalDate.parse(id.substring(0, 10)));
        }
        var map = new java.util.HashMap<java.time.LocalDate, IntervalsWellness>();
        if (!dates.isEmpty()) {
            for (var r : wellnessRepository.findByUserIdAndWellnessDateIn(userId, dates)) {
                map.put(r.getWellnessDate(), r);
            }
        }
        return map;
    }

    private void saveWellnessNode(Long userId, JsonNode w,
                                  java.util.Map<java.time.LocalDate, IntervalsWellness> existing) {
        try {
            String id = w.path("id").asText("");
            if (id.length() < 10) return;
            java.time.LocalDate date = java.time.LocalDate.parse(id.substring(0, 10));
            payloads.sanitizePayloadPii(w);
            var row = existing.getOrDefault(date,
                    IntervalsWellness.builder().userId(userId).wellnessDate(date).build());
            // Merge so a stripped response can't wipe stored fields.
            row.setPayloadJson(objectMapper.writeValueAsString(
                    payloads.mergeJson(row.getPayloadJson(), w)));
            projectWellnessFields(row, w);
            wellnessRepository.save(row);
        } catch (Exception e) {
            log.debug("Mirror persist wellness failed: {}", e.getMessage());
        }
    }

    /** Verbatim wellness payloads for a range — same List<Map> shape the API path produces. */
    public java.util.List<java.util.Map<String, Object>> findWellnessPayloads(
            Long userId, java.time.LocalDate from, java.time.LocalDate to) {
        var out = new java.util.ArrayList<java.util.Map<String, Object>>();
        for (var row : wellnessRepository
                .findByUserIdAndWellnessDateBetweenOrderByWellnessDateAsc(userId, from, to)) {
            if (Boolean.TRUE.equals(row.getProjected())) {
                out.add(projectedWellnessMap(row));
                continue;
            }
            try {
                out.add(objectMapper.readValue(row.getPayloadJson(),
                        new com.fasterxml.jackson.core.type.TypeReference<java.util.Map<String, Object>>() {}));
            } catch (Exception e) {
                log.debug("Mirror wellness parse failed: {}", e.getMessage());
            }
        }
        return out;
    }

    /** Persist a wellness-bulk update into the mirror payload (field-level merge). */
    public void mergeWellnessUpdate(Long userId, java.util.Map<String, Object> update) {
        try {
            Object idObj = update.get("id");
            if (idObj == null) return;
            String id = String.valueOf(idObj);
            if (id.length() < 10) return;
            java.time.LocalDate date = java.time.LocalDate.parse(id.substring(0, 10));
            var row = wellnessRepository.findByUserIdAndWellnessDate(userId, date)
                    .orElseGet(() -> IntervalsWellness.builder().userId(userId).wellnessDate(date).build());
            ObjectNode upd = objectMapper.valueToTree(update);
            payloads.sanitizePayloadPii(upd);
            row.setPayloadJson(objectMapper.writeValueAsString(
                    payloads.mergeJson(row.getPayloadJson(), upd)));
            wellnessRepository.save(row);
        } catch (Exception e) {
            log.debug("Mirror wellness update merge failed: {}", e.getMessage());
        }
    }

    /** Extract the served fields into real columns at persist time. */
    private void projectWellnessFields(IntervalsWellness row, JsonNode w) {
        try {
            row.setCtl(MirrorPayloads.num(w, "ctl")); row.setAtl(MirrorPayloads.num(w, "atl")); row.setTsb(MirrorPayloads.num(w, "tsb"));
            row.setRampRate(MirrorPayloads.num(w, "rampRate")); row.setHrv(MirrorPayloads.num(w, "hrv"));
            row.setRestingHr(MirrorPayloads.intNum(w, "restingHR"));
            row.setSleepSecs(MirrorPayloads.intNum(w, "sleepSecs")); row.setSleepScore(MirrorPayloads.num(w, "sleepScore"));
            row.setWeightKg(MirrorPayloads.num(w, "weight")); row.setSpO2(MirrorPayloads.num(w, "spO2"));
            row.setReadiness(MirrorPayloads.num(w, "readiness")); row.setFatigue(MirrorPayloads.num(w, "fatigue"));
            row.setMood(MirrorPayloads.num(w, "mood")); row.setSoreness(MirrorPayloads.num(w, "soreness"));
            row.setStress(MirrorPayloads.num(w, "stress"));
            row.setProjected(true);
        } catch (Exception e) {
            log.debug("Wellness projection failed for {}: {}", row.getWellnessDate(), e.getMessage());
        }
    }

    /** Build the served map straight from columns — no JSON parsing. */
    private java.util.Map<String, Object> projectedWellnessMap(IntervalsWellness r) {
        var m = new java.util.HashMap<String, Object>();
        m.put("id", r.getWellnessDate().toString());
        if (r.getCtl() != null) m.put("ctl", r.getCtl());
        if (r.getAtl() != null) m.put("atl", r.getAtl());
        if (r.getTsb() != null) m.put("tsb", r.getTsb());
        if (r.getRampRate() != null) m.put("rampRate", r.getRampRate());
        if (r.getHrv() != null) m.put("hrv", r.getHrv());
        if (r.getRestingHr() != null) m.put("restingHR", r.getRestingHr());
        if (r.getSleepSecs() != null) m.put("sleepSecs", r.getSleepSecs());
        if (r.getSleepScore() != null) m.put("sleepScore", r.getSleepScore());
        if (r.getWeightKg() != null) m.put("weight", r.getWeightKg());
        if (r.getSpO2() != null) m.put("spO2", r.getSpO2());
        if (r.getReadiness() != null) m.put("readiness", r.getReadiness());
        if (r.getFatigue() != null) m.put("fatigue", r.getFatigue());
        if (r.getMood() != null) m.put("mood", r.getMood());
        if (r.getSoreness() != null) m.put("soreness", r.getSoreness());
        if (r.getStress() != null) m.put("stress", r.getStress());
        return m;
    }
}
