import { calculateWorkoutMacros, getWorkoutType } from '../../utils/nutrition/workoutMacros';
import { estimateSubstrateOxidation } from '../../utils/nutrition/effortEstimation';
import { getActivityKcal, workKjToKcal } from '../../utils/nutrition/energy';
import { plannedWorkoutMetrics } from './useNutritionData';

// Above this IF the workout is fueled like intervals; below it like endurance
const INTERVAL_IF_PCT = 88;

/**
 * Everything the per-workout card shows: kcal, intensity, workout type,
 * macro plan and substrate split. Intensity comes from the activity's
 * own icu_intensity when it exists — calculated metrics are the fallback
 * for planned workouts.
 */
export function itemNutrition(item, weight, sportSettingsList) {
  const isCompleted = item.isCompleted;
  const metrics = isCompleted ? null : plannedWorkoutMetrics(item, sportSettingsList);
  const itemKcal = isCompleted
    ? getActivityKcal(item)
    : (metrics?.work ? workKjToKcal(metrics.work) : 0);

  const durationMin = item.moving_time ? Math.round(item.moving_time / 60) : 60;

  // Normalize IF to a percentage — icu_intensity is sometimes 0-1, sometimes 0-100
  const rawIF = item.icu_intensity || metrics?.icu_intensity || 0;
  const normalizedIF = rawIF > 2 ? rawIF : rawIF * 100;
  const activityIF = normalizedIF > 0 ? Math.min(1, Math.max(0, normalizedIF / 100)) : null;
  const wType = activityIF !== null
    ? (normalizedIF >= INTERVAL_IF_PCT ? 'interval' : 'endurance')
    : getWorkoutType(item);
  const macros = itemKcal > 0 && weight > 0 ? calculateWorkoutMacros(itemKcal, weight, durationMin, wType, activityIF) : null;
  const substrate = itemKcal > 0 && normalizedIF > 0
    ? estimateSubstrateOxidation(itemKcal, normalizedIF, null)
    : null;

  return { itemKcal, normalizedIF, wType, macros, substrate };
}
