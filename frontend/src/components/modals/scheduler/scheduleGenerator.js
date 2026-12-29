import { isDeloadWeek, getProgressionScale, getProgressionLevel } from '../../../utils/cycleUtils';
import { calculateWorkoutMetrics } from '../../../utils/workoutUtils';

const DAY_NAME_TO_INDEX = {
  Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7
};

const INDEX_TO_DAY_NAME = {
  1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 7: 'Sun'
};

/** ISO week number — weeks start on Monday, week 1 contains the year's first Thursday. */
export function getIsoWeekNumber(date) {
  const d = new Date(date);
  const dayOfWeek = d.getDay() === 0 ? 7 : d.getDay();
  const thursday = new Date(d);
  thursday.setDate(d.getDate() - dayOfWeek + 4);
  const yearStart = new Date(thursday.getFullYear(), 0, 1);
  return Math.ceil((((thursday - yearStart) / 86400000) + 1) / 7);
}

/** Year-week key ("2026-W45") used for weekly totals. The year is the
 *  ISO week-year (the year of the week's Thursday), not the date's year. */
export function getWeekKey(date) {
  const d = new Date(date);
  const dayOfWeek = d.getDay() === 0 ? 7 : d.getDay();
  const thursday = new Date(d);
  thursday.setDate(d.getDate() - dayOfWeek + 4);
  return `${thursday.getFullYear()}-W${getIsoWeekNumber(d)}`;
}

/** Every workout date in the plan period with hard/easy type, target
 *  minutes and TSS progression metadata. */
export function generateScheduleDates(config) {
  if (!config?.startDate || !config?.endDate || !config?.workoutDays) return [];

  const workoutDayIndices = config.workoutDays.map(d => DAY_NAME_TO_INDEX[d]);
  const hardDayIndices = (config.hardDays || []).map(d => DAY_NAME_TO_INDEX[d]);
  const daySpecificHardCategories = config.daySpecificHardCategories || {};
  const dailyMinutes = config.dailyMinutes || {};

  const dates = [];
  const start = new Date(config.startDate);
  const end = new Date(config.endDate);

  // Even/odd week scheduling is only available without deload weeks,
  // and disables progression (flat load on the scheduled weeks)
  const weekParity = config.deloadWeek?.enabled ? 'all' : (config.weekParity || 'all');
  const effectiveProgressive = config.progressiveWeekLoad && weekParity === 'all';

  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const dayOfWeek = d.getDay() === 0 ? 7 : d.getDay();
    if (!workoutDayIndices.includes(dayOfWeek)) continue;
    if (weekParity !== 'all') {
      const isEvenWeek = getIsoWeekNumber(d) % 2 === 0;
      if ((weekParity === 'even') !== isEvenWeek) continue;
    }
    const isHard = hardDayIndices.includes(dayOfWeek);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const dayName = INDEX_TO_DAY_NAME[dayOfWeek];

    const isDeload = isDeloadWeek(`${year}-${month}-${day}`, config.deloadWeek, config.startDate);
    const actualIsHard = isHard && !(isDeload && config.deloadWeek?.enabled);
    const baseMinutes = dailyMinutes[dayName] || 60;
    const baseMinutesMin = (config.dailyMinutesMin || {})[dayName] || 0;
    const progressionScale = getProgressionScale(d, config.deloadWeek, isDeload, effectiveProgressive, config.startDate);
    const progressionLevel = getProgressionLevel(d, config.deloadWeek, isDeload, effectiveProgressive, config.startDate);

    // During deload weeks, scale down duration by deload percentage
    const deloadFactor = (config.deloadWeek?.deloadPercent ?? 60) / 100;
    const targetMinutes = (isDeload && config.deloadWeek?.enabled) ? Math.round(baseMinutes * deloadFactor) : baseMinutes;
    const targetMinutesMin = (isDeload && config.deloadWeek?.enabled) ? Math.round(baseMinutesMin * deloadFactor) : baseMinutesMin;

    const dateEntry = {
      date: `${year}-${month}-${day}`,
      type: actualIsHard ? 'Hard' : 'Easy',
      dayOfWeek,
      isDeloadWeek: isDeload,
      targetMinutes,
      targetMinutesMin,
      progressionScale,
      progressionLevel
    };

    if (actualIsHard && daySpecificHardCategories[dayName]) {
      dateEntry.hardCategories = daySpecificHardCategories[dayName];
    }

    dates.push(dateEntry);
  }
  return dates;
}

/** Per-date min/max duration for the backend workout requests. */
export function calculateDurationDistribution(scheduleDates) {
  const durationsMap = {};
  scheduleDates.forEach(dateInfo => {
    durationsMap[dateInfo.date] = {
      max: dateInfo.targetMinutes || 60,
      min: dateInfo.targetMinutesMin || 0
    };
  });
  return durationsMap;
}

/** One random workout category per schedule date — day-specific hard
 *  categories first, global hard categories as fallback, Endurance for
 *  easy days and when nothing is configured. */
export function pickCategory(dateInfo, hardCategories) {
  if (dateInfo.type === 'Easy') return 'Endurance';

  const daySpecificCategories = dateInfo.hardCategories || [];
  if (daySpecificCategories.length > 0) {
    return daySpecificCategories[Math.floor(Math.random() * daySpecificCategories.length)];
  }
  const categories = hardCategories || [];
  if (categories.length === 0) return 'Endurance';
  return categories[Math.floor(Math.random() * categories.length)];
}

/** Backend request shape for one schedule date. */
export function buildWorkoutRequests(scheduleDates, trainingConfig, durationsMap) {
  return scheduleDates.map(dateInfo => {
    const durations = durationsMap[dateInfo.date] || { max: 60, min: 0 };
    return {
      date: dateInfo.date,
      category: pickCategory(dateInfo, trainingConfig.hardCategories),
      maxDuration: durations.max,
      minDuration: durations.min,
      progressionScale: dateInfo.progressionScale || 1.0,
      activityType: trainingConfig.activityType || 'Cycling'
    };
  });
}

/** The effective FTP for metric computation — indoor FTP when the plan
 *  is indoor and one is configured. */
export function effectiveFtp(trainingConfig, fitnessData, athleteProfile) {
  const sportKey = trainingConfig.activityType === 'Running' ? 'Run' : 'Ride';
  const setting = athleteProfile?.sportSettings?.find(s =>
    s.types && s.types.some(t => t === sportKey)
  );
  const baseFtp = trainingConfig.activityType === 'Running'
    ? (fitnessData?.runningFtp || fitnessData?.ftp || 250)
    : (fitnessData?.ftp || 250);
  const indoor = !!trainingConfig.indoor;
  return { ftp: indoor && setting?.indoor_ftp > 0 ? setting.indoor_ftp : baseFtp, indoor };
}

/** Merge generated events with metrics and the regeneration metadata the
 *  calendar preview needs. */
export function enrichEventsWithMetrics(events, workoutRequests, scheduleDates, trainingConfig, ftp, indoor) {
  return events.map((event, idx) => {
    const metrics = calculateWorkoutMetrics(event.workout_doc, ftp);
    const originalRequest = workoutRequests[idx];
    const scheduleDateInfo = scheduleDates.find(sd => sd.date === originalRequest.date);

    return {
      ...event,
      ...metrics,
      indoor,
      category: originalRequest.category,
      type: scheduleDateInfo?.type || 'Easy',
      activityType: trainingConfig.activityType,
      isDeloadWeek: scheduleDateInfo?.isDeloadWeek || false,
      hardCategories: scheduleDateInfo?.type === 'Hard' ? (scheduleDateInfo?.hardCategories || trainingConfig.hardCategories || []) : [],
      originalMaxDuration: originalRequest.maxDuration
    };
  });
}

/** Actual minutes per ISO week across the generated events. */
export function weeklyTotals(eventsWithMetrics) {
  const totals = {};
  eventsWithMetrics.forEach(event => {
    const weekKey = getWeekKey(new Date(event.start_date_local));
    totals[weekKey] = (totals[weekKey] || 0) + (event.moving_time || 0) / 60;
  });
  return totals;
}
