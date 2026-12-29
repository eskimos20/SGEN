package com.sgen.service;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

/**
 * Core Intervals.icu service. Handles activity fetching, aggregation,
 * upload/delete, and training preferences.
 * Interval/stream analysis is delegated to IntervalsActivityAnalysisService.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class IntervalsService {
    private final IntervalsIntervalService intervalsIntervalService;
    private final IntervalsImageService intervalsImageService;
    private final IntervalsStatsService statsService;
    private final IntervalsActivityDetailService activityDetailService;
    private final IntervalsActivityOpsService activityOpsService;
    private final IntervalsStatisticsFetchService statisticsFetchService;


    public Map<String, Object> fetchAllData(String username, String oldest, String newest) {
        return statisticsFetchService.fetchAllData(username, oldest, newest, false);
    }

    public Map<String, Object> fetchAllData(String username, String oldest, String newest, boolean analyze) {
        return statisticsFetchService.fetchAllData(username, oldest, newest, analyze);
    }
    // -------------------------------------------------------------------------
    // Activity details & images
    // -------------------------------------------------------------------------

    public Map<String, Object> getActivityDetails(String username, String activityId) {
        return activityDetailService.getActivityDetails(username, activityId);
    }

    public byte[] getActivityMapImage(String username, String activityId) {
        return intervalsImageService.getActivityMapImage(username, activityId);
    }

    public byte[] getActivityChartImage(String username, String activityId) {
        return intervalsImageService.getActivityChartImage(username, activityId);
    }

    // -------------------------------------------------------------------------
    // Activity mutations
    // -------------------------------------------------------------------------

    public Map<String, Object> updateActivity(String username, String activityId, Map<String, Object> updates) {
        return activityOpsService.updateActivity(username, activityId, updates);
    }

    public void deleteActivity(String username, String activityId) {
        activityOpsService.deleteActivity(username, activityId);
    }

    public JsonNode fetchActivityBestEfforts(String username, String activityId) {
        return intervalsIntervalService.fetchActivityBestEfforts(username, activityId);
    }

    public JsonNode findBestEfforts(String username, String activityId, String stream,
                                    Integer duration, Integer count, Float minValue,
                                    Boolean excludeIntervals) {
        return intervalsIntervalService.findBestEfforts(username, activityId, stream, duration, count, minValue, excludeIntervals);
    }

    public List<Map<String, Object>> computeIntervalsFromStreams(String username, String activityId,
                                                                  String stream, Integer duration, Integer count,
                                                                  Integer skipSeconds, Integer cooldownSeconds) {
        return intervalsIntervalService.computeIntervalsFromStreams(username, activityId, stream, duration, count, skipSeconds, cooldownSeconds);
    }

    public JsonNode updateActivityIntervals(String username, String activityId,
                                            List<Map<String, Object>> intervals,
                                            Integer searchDuration) {
        return activityOpsService.updateActivityIntervals(username, activityId, intervals, searchDuration);
    }

    public Map<String, Object> extractIntervalSummary(JsonNode icuIntervals) {
        return intervalsIntervalService.extractIntervalSummary(icuIntervals);
    }

    public JsonNode uploadActivity(String username, MultipartFile file, String name, String description) {
        return activityOpsService.uploadActivity(username, file, name, description);
    }

    public JsonNode getPowerCurveHistory(String username, String oldest, String newest, String type) {
        return statsService.getPowerCurveHistory(username, oldest, newest, type);
    }

    public JsonNode getTrainingTotalsActivities(String username, String oldest, String newest) {
        return statsService.getTrainingTotalsActivities(username, oldest, newest);
    }

    public boolean testConnection(String username) {
        return statsService.testConnection(username);
    }

    public Map<String, Object> getTrainingPreferences(String username) {
        return statsService.getTrainingPreferences(username);
    }

    public void saveTrainingPreferences(String username, Map<String, Object> preferences) {
        statsService.saveTrainingPreferences(username, preferences);
    }
}