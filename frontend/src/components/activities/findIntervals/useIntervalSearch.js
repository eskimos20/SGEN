import { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { intervalsPayload, plannedIntervals } from '../../../utils/plannedIntervals';

/**
 * Search/plan state for FindIntervalsPanel: stream-type selection,
 * duration/count inputs, the search range, found efforts and the
 * planned-workout application. The panel itself only renders.
 */
export function useIntervalSearch(activityId, plan, timeData, powerData, hrData) {
  const [fromPlan, setFromPlan] = useState(false);
  const [searchType, setSearchType] = useState('watts');
  const [durationMinutes, setDurationMinutes] = useState(5);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [intervalCount, setIntervalCount] = useState(3);
  const [isSearching, setIsSearching] = useState(false);
  const [efforts, setEfforts] = useState(null);
  const [error, setError] = useState(null);
  const [range, setRange] = useState({ min: 0, max: 0 });

  const hasPower = powerData.length > 0 && powerData.some(v => v > 0);
  const hasHR = hrData.length > 0 && hrData.some(v => v > 0);

  // Default searchType to available stream
  useEffect(() => {
    if (!hasPower && hasHR) setSearchType('heartrate');
    else if (hasPower) setSearchType('watts');
  }, [hasPower, hasHR]);

  const totalDurationMin = timeData.length > 0 ? (timeData[timeData.length - 1] || 0) / 60 : 1;
  const searchStartMin = range.min || 0;
  const searchEndMin = range.max > 0 ? range.max : Math.round(totalDurationMin);
  const durationInSeconds = (durationMinutes || 0) * 60 + (durationSeconds || 0);

  const selectSearchType = (type) => {
    setSearchType(type);
    setEfforts(null);
    setFromPlan(false);
    setError(null);
  };

  const applyPlan = () => {
    setError(null);
    setEfforts(null);
    try {
      const values = searchType === 'watts' ? powerData : hrData;
      const alignmentValues = hasPower ? powerData : hrData;
      setEfforts(plannedIntervals(plan.workout_doc.steps, timeData, alignmentValues).map(r => {
        const slice = values.slice(r.start_index, r.end_index).filter(v => v > 0);
        return {
          ...r,
          average: slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : 0,
          duration: Math.round((timeData[r.end_index] ?? timeData.at(-1) + 1) - timeData[r.start_index])
        };
      }));
      setFromPlan(true);
    } catch (err) {
      setFromPlan(false);
      setError(err.message);
    }
  };

  const handlePlanToggle = (enabled) => {
    if (enabled) {
      applyPlan();
    } else {
      setFromPlan(false);
      setEfforts(null);
      setError(null);
    }
  };

  const handleSearch = async () => {
    setFromPlan(false);
    setIsSearching(true);
    setError(null);
    setEfforts(null);

    if (durationInSeconds <= 0) return;

    try {
      // Intervals are computed locally from streams by the backend and
      // returned in chronological order.
      const params = {
        stream: searchType,
        duration: durationInSeconds,
        count: intervalCount
      };
      const skipSeconds = Math.round(searchStartMin * 60);
      const cooldownSeconds = Math.round((totalDurationMin - searchEndMin) * 60);
      if (skipSeconds > 0) {
        params.skipSeconds = skipSeconds;
      }
      if (cooldownSeconds > 0) {
        params.cooldownSeconds = cooldownSeconds;
      }
      const response = await api.get(`/statistics/activity/${activityId}/compute-intervals`, { params });
      const data = response.data;
      if (data.efforts && Array.isArray(data.efforts) && data.efforts.length > 0) {
        setEfforts(data.efforts);
      } else {
        setError('No intervals found for these criteria.');
      }
    } catch (err) {
      console.error('Find intervals error:', err);
      setError(err.response?.data?.error || 'Failed to search for intervals.');
    } finally {
      setIsSearching(false);
    }
  };

  const clearEfforts = () => {
    setEfforts(null);
    setFromPlan(false);
  };

  /** The imperative API the parent edit form uses on Save. */
  const pendingApi = {
    hasPendingEfforts: () => !!(efforts && efforts.length > 0),
    getPendingPayload: () => {
      if (!efforts || efforts.length === 0) return null;
      if (fromPlan) return intervalsPayload(efforts);
      return efforts.map((effort, idx) => ({
        start_index: effort.start_index,
        end_index: effort.end_index,
        type: 'WORK',
        label: `${searchType === 'watts' ? 'Power' : 'HR'} #${idx + 1}`
      }));
    },
    getSearchDuration: () => fromPlan ? null : durationInSeconds,
    clearEfforts
  };

  return {
    fromPlan, searchType, durationMinutes, setDurationMinutes, durationSeconds, setDurationSeconds,
    intervalCount, setIntervalCount, isSearching, efforts, error, range, setRange,
    hasPower, hasHR, totalDurationMin, searchStartMin, searchEndMin, durationInSeconds,
    selectSearchType, handlePlanToggle, handleSearch, clearEfforts, pendingApi
  };
}
