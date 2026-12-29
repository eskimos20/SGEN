/**
 * Energy accounting — kcal conversions, BMR/TDEE and activity levels.
 */

/**
 * Get kcal burned for a completed activity.
 * Prefers the direct 'calories' field from intervals.icu (total metabolic calories).
 * Falls back to converting icu_joules (mechanical work) with ~25% efficiency.
 * @param {Object} activity - Activity object with calories and/or icu_joules
 * @returns {number} Estimated total kcal burned
 */
export const getActivityKcal = (activity) => {
  if (!activity) return 0;
  // Prefer direct calories field from intervals.icu
  if (activity.calories && activity.calories > 0) {
    return Math.round(activity.calories);
  }
  // Fallback: convert mechanical work (icu_joules) with ~25% efficiency
  if (activity.icu_joules && activity.icu_joules > 0) {
    return Math.round((activity.icu_joules / 0.25) / 4184);
  }
  return 0;
};

/**
 * Legacy helper — convert raw joules to kcal with efficiency factor.
 * Prefer getActivityKcal(activity) when you have the full activity object.
 * @param {number} joules - Mechanical energy in joules
 * @returns {number} Estimated total kcal burned
 */
export const joulesToKcal = (joules) => {
  if (!joules || joules <= 0) return 0;
  return Math.round((joules / 0.25) / 4184);
};

/**
 * Convert workout kJ (mechanical work) to estimated total kcal burned
 * Assumes ~25% mechanical efficiency (typical for cycling/running)
 * @param {number} kj - Mechanical work in kJ
 * @returns {number} Estimated total kcal burned
 */
export const workKjToKcal = (kj) => {
  if (!kj || kj <= 0) return 0;
  return Math.round((kj / 0.25) / 4.184);
};

/**
 * Calculate BMR using Mifflin-St Jeor equation
 * @param {number} weightKg - Weight in kg
 * @param {number} heightCm - Height in cm
 * @param {number} age - Age in years
 * @param {string} sex - 'male' or 'female'
 * @returns {number} BMR in kcal/day
 */
export const calculateBMR = (weightKg, heightCm, age, sex) => {
  if (!weightKg || !heightCm || !age) return 0;
  
  // Mifflin-St Jeor
  const base = (10 * weightKg) + (6.25 * heightCm) - (5 * age);
  return Math.round(sex === 'female' ? base - 161 : base + 5);
};

/**
 * Activity level multipliers (PAL - Physical Activity Level)
 */
export const ACTIVITY_LEVELS = [
  { key: 'sedentary', label: 'Sedentary', description: 'Little or no exercise', factor: 1.2 },
  { key: 'light', label: 'Lightly Active', description: 'Light exercise 1-3 days/week', factor: 1.375 },
  { key: 'moderate', label: 'Moderately Active', description: 'Moderate exercise 3-5 days/week', factor: 1.55 },
  { key: 'active', label: 'Very Active', description: 'Hard exercise 6-7 days/week', factor: 1.725 },
  { key: 'extreme', label: 'Extremely Active', description: 'Very hard exercise & physical job', factor: 1.9 },
];

/**
 * Calculate TDEE (Total Daily Energy Expenditure)
 * @param {number} bmr - Basal Metabolic Rate
 * @param {string} activityLevel - Activity level key
 * @returns {number} TDEE in kcal/day
 */
export const calculateTDEE = (bmr, activityLevel = 'moderate') => {
  if (!bmr) return 0;
  const level = ACTIVITY_LEVELS.find(l => l.key === activityLevel);
  const factor = level ? level.factor : 1.55;
  return Math.round(bmr * factor);
};

/**
 * Estimate activity level from weekly training hours
 * @param {number} weeklyHours - Total training hours per week
 * @returns {string} Activity level key
 */
export const estimateActivityLevel = (weeklyHours) => {
  if (!weeklyHours || weeklyHours <= 0) return 'sedentary';
  if (weeklyHours < 3) return 'light';
  if (weeklyHours < 6) return 'moderate';
  if (weeklyHours < 10) return 'active';
  return 'extreme';
};

/**
 * Calculate daily nutrition summary
 * @param {number} bmr - Basal metabolic rate
 * @param {string} activityLevel - Activity level key
 * @param {Array} dayActivities - Completed activities for the day (with icu_joules)
 * @param {Array} dayPlannedEvents - Planned events for the day
 * @param {number} weightKg - Athlete weight in kg
 * @returns {Object} Daily nutrition summary
 */
export const calculateDailyNutrition = (bmr, activityLevel, dayActivities = [], dayPlannedEvents = [], weightKg = 70) => {
  const tdee = calculateTDEE(bmr, activityLevel);
  
  // Calculate kcal from completed activities
  const completedKcal = dayActivities.reduce((sum, a) => {
    return sum + joulesToKcal(a.icu_joules || 0);
  }, 0);

  // Calculate estimated kcal from planned events
  const plannedKcal = dayPlannedEvents.reduce((sum, e) => {
    if (e.work || e.icu_joules) {
      return sum + (e.icu_joules ? joulesToKcal(e.icu_joules) : workKjToKcal(e.work));
    }
    return sum;
  }, 0);

  const totalExerciseKcal = completedKcal + plannedKcal;
  const totalDailyNeed = tdee + totalExerciseKcal;

  return {
    bmr,
    tdee,
    completedKcal,
    plannedKcal,
    totalExerciseKcal,
    totalDailyNeed,
    activityLevel
  };
};

/**
 * Format height from meters to cm if needed
 * intervals.icu stores height in meters (e.g., 1.83)
 * @param {number} height - Height value
 * @returns {number} Height in cm
 */
export const normalizeHeightToCm = (height) => {
  if (!height) return 0;
  // If height < 3, assume it's in meters
  if (height < 3) return Math.round(height * 100);
  return Math.round(height);
};
