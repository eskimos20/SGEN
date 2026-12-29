/**
 * Per-workout macro recommendations — what to eat during and after training.
 */

/**
 * Calculate macro recommendations for a workout
 * @param {number} workoutKcal - Calories burned during workout
 * @param {number} weightKg - Athlete weight in kg
 * @param {number} durationMinutes - Workout duration in minutes
 * @param {string} workoutType - 'endurance', 'interval', or 'strength'
 * @param {number|null} intensityFactor - Optional 0-1 scale (0=light, 0.5=moderate, 1=hard). When provided, continuously scales carb rates instead of using the binary isHigh flag.
 * @returns {Object} Macro recommendations
 */
export const calculateWorkoutMacros = (workoutKcal, weightKg, durationMinutes, workoutType = 'endurance', intensityFactor = null) => {
  if (!workoutKcal || !weightKg) return null;

  const durationHours = (durationMinutes || 60) / 60;
  const isHigh = workoutType === 'interval';
  const iF = intensityFactor !== null ? Math.min(1, Math.max(0, intensityFactor)) : (isHigh ? 1.0 : 0.0);

  // During-workout fueling: scale with intensity, nothing needed for short/easy sessions
  let carbsDuringTotal = 0;
  if (durationMinutes >= 45) {
    const maxRate = durationMinutes <= 60 ? 45
      : durationMinutes <= 120 ? 70
      : 85;
    const baseRate = durationMinutes <= 60 ? 0
      : durationMinutes <= 120 ? 30
      : 40;
    const rate = Math.round(baseRate + (maxRate - baseRate) * iF);
    const fuelingHours = (durationMinutes - 15) / 60;
    carbsDuringTotal = Math.round(rate * fuelingHours);
  }
  const carbsDuringKcal = carbsDuringTotal * 4;

  // Total recovery budget (~95% of workout kcal, minus what is consumed during)
  const totalBudgetKcal = Math.round(workoutKcal * 0.95);
  const recoveryBudgetKcal = Math.max(0, totalBudgetKcal - carbsDuringKcal);

  // Post-workout snack (0-30 min after) — quick carbs + moderate protein
  const postIntensityFactor = 0.6 + 0.2 * iF;
  const postDurationFactor = durationMinutes < 60 ? 0.7
    : durationMinutes < 120 ? 1.0
    : durationMinutes < 240 ? 1.2
    : 1.4;
  let carbsPostGrams = Math.round(weightKg * postIntensityFactor * postDurationFactor);
  const proteinPostBase = 0.15 + 0.1 * iF;
  let proteinPostGrams = Math.round(weightKg * proteinPostBase * postDurationFactor);

  // Recovery meal (1-2h after) — protein, fat, then carbs to fill the budget
  const recoveryDurationFactor = durationMinutes < 60 ? 0.6
    : durationMinutes < 120 ? 1.0
    : durationMinutes < 240 ? 1.3
    : 1.5;
  const proteinRecoveryBase = 0.3 + 0.15 * iF;
  let proteinRecoveryGrams = Math.round(weightKg * proteinRecoveryBase * recoveryDurationFactor);
  const fatRecoveryBase = 0.1 + 0.1 * iF;
  let fatRecoveryGrams = Math.round(weightKg * fatRecoveryBase * recoveryDurationFactor);

  // Scale post + recovery down if it exceeds the recovery budget
  let carbsPostKcal = carbsPostGrams * 4;
  let proteinPostKcal = proteinPostGrams * 4;
  let proteinRecoveryKcal = proteinRecoveryGrams * 4;
  let fatRecoveryKcal = fatRecoveryGrams * 9;

  const recoveryKcal = carbsPostKcal + proteinPostKcal + proteinRecoveryKcal + fatRecoveryKcal;
  if (recoveryKcal > recoveryBudgetKcal) {
    const scale = recoveryBudgetKcal / recoveryKcal;
    carbsPostGrams = Math.round(carbsPostGrams * scale);
    proteinPostGrams = Math.round(proteinPostGrams * scale);
    proteinRecoveryGrams = Math.round(proteinRecoveryGrams * scale);
    fatRecoveryGrams = Math.round(fatRecoveryGrams * scale);
    carbsPostKcal = carbsPostGrams * 4;
    proteinPostKcal = proteinPostGrams * 4;
    proteinRecoveryKcal = proteinRecoveryGrams * 4;
    fatRecoveryKcal = fatRecoveryGrams * 9;
  }

  // Fill remaining recovery budget with carbs
  const carbsRecoveryKcal = Math.max(0, recoveryBudgetKcal - (carbsPostKcal + proteinPostKcal + proteinRecoveryKcal + fatRecoveryKcal));
  const carbsRecoveryGrams = Math.round(carbsRecoveryKcal / 4);

  const totalRecoveryKcal = carbsDuringKcal + carbsPostKcal + proteinPostKcal + carbsRecoveryKcal + proteinRecoveryKcal + fatRecoveryKcal;

  return {
    during: {
      carbsGrams: carbsDuringTotal,
      carbsKcal: carbsDuringKcal,
      carbsPerHour: durationHours > 0 ? Math.round(carbsDuringTotal / durationHours) : 0,
      applicable: carbsDuringTotal > 0
    },
    postWorkout: {
      carbsGrams: carbsPostGrams,
      carbsKcal: carbsPostKcal,
      proteinGrams: proteinPostGrams,
      proteinKcal: proteinPostKcal,
      totalKcal: carbsPostKcal + proteinPostKcal,
      timing: '0-30 min after'
    },
    recoveryMeal: {
      carbsGrams: carbsRecoveryGrams,
      carbsKcal: carbsRecoveryKcal,
      proteinGrams: proteinRecoveryGrams,
      proteinKcal: proteinRecoveryKcal,
      fatGrams: fatRecoveryGrams,
      fatKcal: fatRecoveryKcal,
      totalKcal: carbsRecoveryKcal + proteinRecoveryKcal + fatRecoveryKcal,
      timing: '1-2 hours after'
    },
    totalRecoveryKcal,
    workoutKcal
  };
};

/**
 * Determine workout type from activity data
 * @param {Object} activity - Activity or event object
 * @returns {string} 'endurance', 'interval', or 'strength'
 */
export const getWorkoutType = (activity) => {
  if (!activity) return 'endurance';
  
  const name = (activity.name || '').toLowerCase();
  const type = (activity.type || '').toLowerCase();
  
  if (name.includes('interval') || name.includes('vo2') || name.includes('sprint') ||
      name.includes('threshold') || name.includes('anaerobic') || name.includes('tempo') ||
      name.includes('sweetspot')) {
    return 'interval';
  }
  if (type.includes('weight') || type.includes('strength') || type.includes('yoga')) {
    return 'strength';
  }
  return 'endurance';
};
