import { useState, useEffect, useMemo } from 'react';
import api from '../../api/axios';
import { calculateAge } from '../../utils/athleteUtils';
import {
  calculateBMR,
  calculateTDEE,
  estimateActivityLevel,
  getActivityKcal,
  workKjToKcal,
  normalizeHeightToCm,
} from '../../utils/nutrition/energy';
import { calculateWorkoutMetrics } from '../../utils/workoutUtils';
import { getSportSettingsForType } from '../../utils/zoneUtils';
import { getCalendarDisplayRange } from '../../utils/calendarUtils';
import { getItemsForDate } from '../../utils/calendarDayItems';

/** The Monday-Sunday week containing the date, as yyyy-mm-dd strings. */
function weekRangeFor(selectedDate) {
  const d = new Date(selectedDate);
  const dayOfWeek = d.getDay() === 0 ? 7 : d.getDay();
  const weekStart = new Date(d);
  weekStart.setDate(d.getDate() - dayOfWeek + 1);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);

  return {
    startStr: weekStart.toISOString().split('T')[0],
    endStr: weekEnd.toISOString().split('T')[0]
  };
}

/** Training hours in the week — completed activities plus planned
 *  workouts, but a planned workout is only counted on days without a
 *  completed activity (the plan was replaced by reality). */
function weeklyTrainingHours(weekRange, calendarActivities, calendarEvents) {
  const { startStr, endStr } = weekRange;
  let totalSeconds = 0;

  const completedDates = new Set();
  (calendarActivities || []).forEach(a => {
    const aDate = a.start_date_local?.substring(0, 10);
    if (aDate >= startStr && aDate <= endStr && a.moving_time) {
      totalSeconds += a.moving_time;
      completedDates.add(aDate);
    }
  });

  (calendarEvents || []).forEach(e => {
    if (e.category && e.category !== 'WORKOUT') return;
    const eDate = e.start_date_local?.substring(0, 10);
    if (eDate >= startStr && eDate <= endStr && e.moving_time && !completedDates.has(eDate)) {
      totalSeconds += e.moving_time;
    }
  });

  return totalSeconds / 3600;
}

/** Metrics for a planned workout — null when the event carries no steps. */
export function plannedWorkoutMetrics(event, sportSettingsList) {
  if (!event.workout_doc?.steps) return null;
  const activityType = event.workout_doc?.sport_type || event.activityType || event.sport_type || event.type || 'Ride';
  const sportSettings = getSportSettingsForType(sportSettingsList, activityType);
  return calculateWorkoutMetrics(event.workout_doc, event.indoor ? sportSettings.indoorFtp : sportSettings.ftp);
}

/** kcal a planned workout is expected to burn, from its steps. */
export function plannedWorkoutKcal(event, sportSettingsList) {
  const metrics = plannedWorkoutMetrics(event, sportSettingsList);
  return metrics?.work ? workKjToKcal(metrics.work) : 0;
}

/**
 * Everything the nutrition page derives: athlete profile, the selected
 * day's items, weekly training volume and the energy-balance numbers.
 */
export function useNutritionData({ hasIntervalsConfig, authLoading, calendarEvents, calendarActivities, fetchCalendarData, isDateRangeCovered }) {
  const [athleteProfile, setAthleteProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [activityLevelOverride, setActivityLevelOverride] = useState(null);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [sexOverride, setSexOverride] = useState(null);
  const [adHocKcal, setAdHocKcal] = useState(0);

  useEffect(() => {
    if (authLoading || !hasIntervalsConfig) {
      setLoadingProfile(false);
      return;
    }

    let cancelled = false;
    api.get('/statistics/athlete-profile')
      .then(response => { if (!cancelled) setAthleteProfile(response.data); })
      .catch(err => console.warn('Nutrition: athlete profile fetch failed', err))
      .finally(() => { if (!cancelled) setLoadingProfile(false); });
    return () => { cancelled = true; };
  }, [hasIntervalsConfig, authLoading]);

  useEffect(() => {
    if (!hasIntervalsConfig) return;
    const date = new Date(selectedDate);
    const { oldest, newest } = getCalendarDisplayRange(date);
    if (!isDateRangeCovered(oldest, newest)) {
      fetchCalendarData(oldest, newest);
    }
  }, [selectedDate, hasIntervalsConfig]);

  const athlete = athleteProfile?.athlete;
  const weight = athlete?.icu_weight || athlete?.weight || 0;
  const heightCm = normalizeHeightToCm(athlete?.height || 0);
  const age = calculateAge(athlete?.icu_date_of_birth);
  // intervals.icu uses 'M'/'F', normalize to 'male'/'female' for BMR calculation
  const rawSex = sexOverride || (athlete?.sex === 'M' ? 'male' : athlete?.sex === 'F' ? 'female' : null);
  const sex = rawSex || 'male';

  const bmr = calculateBMR(weight, heightCm, age, sex);

  // Completed activities and planned workouts only — notes etc. burn nothing
  const dayItems = useMemo(() => {
    const items = getItemsForDate(selectedDate, calendarActivities || [], calendarEvents || [], []);
    return items.filter(i => i.isCompleted || i.category === 'WORKOUT');
  }, [selectedDate, calendarActivities, calendarEvents]);

  const completedActivities = dayItems.filter(i => i.isCompleted);
  const plannedEvents = dayItems.filter(i => !i.isCompleted);

  const weekRange = useMemo(() => weekRangeFor(selectedDate), [selectedDate]);
  const weeklyHours = useMemo(
    () => weeklyTrainingHours(weekRange, calendarActivities, calendarEvents),
    [weekRange, calendarActivities, calendarEvents]
  );

  const autoActivityLevel = estimateActivityLevel(weeklyHours);
  const activityLevel = activityLevelOverride || autoActivityLevel;
  const tdee = calculateTDEE(bmr, activityLevel);

  const completedKcal = completedActivities.reduce((sum, a) => sum + getActivityKcal(a), 0);
  const plannedKcal = plannedEvents.reduce(
    (sum, e) => sum + plannedWorkoutKcal(e, athleteProfile?.sportSettings), 0
  );

  const totalExerciseKcal = completedKcal + plannedKcal + adHocKcal;
  const totalDailyNeed = tdee + totalExerciseKcal;

  // The ad-hoc estimate belongs to the day it was made for
  useEffect(() => {
    setAdHocKcal(0);
  }, [selectedDate]);

  // Navigate date (use noon to avoid DST issues, format as local date)
  const navigateDate = (days) => {
    const d = new Date(selectedDate + 'T12:00:00');
    d.setDate(d.getDate() + days);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    setSelectedDate(`${year}-${month}-${day}`);
  };

  return {
    athleteProfile, athlete, loadingProfile,
    weight, heightCm, age, sex, sexOverride, setSexOverride,
    bmr, tdee, weeklyHours,
    autoActivityLevel, activityLevel, activityLevelOverride, setActivityLevelOverride,
    dayItems, totalExerciseKcal, totalDailyNeed,
    selectedDate, setSelectedDate, navigateDate,
    adHocKcal, setAdHocKcal,
  };
}
