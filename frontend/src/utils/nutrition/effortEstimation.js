import { DEFAULT_HR_ZONES } from '../zoneUtils.js';
import { workKjToKcal } from './energy.js';

/**
 * Effort-based energy estimation — MET profiles, zone interpolation and
 * substrate (carb/fat) oxidation for workouts without power data.
 */

/**
 * MET values for common activities at different effort levels.
 * MET (Metabolic Equivalent of Task) = kcal/kg/hour
 * Sources: Compendium of Physical Activities (Ainsworth et al.)
 */
export const EFFORT_LEVELS = [
  { key: 'light', label: 'Light', description: 'Easy pace, conversational' },
  { key: 'moderate', label: 'Moderate', description: 'Steady effort, slightly breathless' },
  { key: 'hard', label: 'Hard', description: 'High effort, difficult to talk' },
];

export const DEFAULT_MET_VALUES = {
  light: 4.0,
  moderate: 6.0,
  hard: 9.0,
};

/**
 * Sport-specific MET ranges, keyed by intervals.icu activity type.
 * `min` is the approximate MET at zone 1, `max` at the top zone — the zone
 * slider interpolates linearly between them. Anchored on the Compendium of
 * Physical Activities (Ainsworth et al.): e.g. skate skiing at a moderate
 * pace is ~9-12 MET, so the generic 4-9 scale badly undercounts it.
 * Sports not listed fall back to the generic 4.0-9.0 range.
 */
export const SPORT_MET_PROFILES = {
  Run:            { min: 7.0, max: 16.0 },
  VirtualRun:     { min: 7.0, max: 16.0 },
  TrailRun:       { min: 7.5, max: 16.5 },
  NordicSki:      { min: 7.5, max: 19.0 },
  SkiTouring:     { min: 6.0, max: 12.0 },
  AlpineSki:      { min: 4.5, max: 9.0 },
  Snowboard:      { min: 4.5, max: 9.0 },
  IceSkate:       { min: 7.0, max: 15.0 },
  SpeedSkate:     { min: 7.0, max: 15.0 },
  Swim:           { min: 5.0, max: 14.0 },
  OpenWaterSwim:  { min: 5.0, max: 14.0 },
  Rowing:         { min: 4.5, max: 15.0 },
  IndoorRow:      { min: 4.5, max: 15.0 },
  Kayaking:       { min: 4.0, max: 12.0 },
  Canoeing:       { min: 4.0, max: 12.0 },
  SUP:            { min: 4.0, max: 11.0 },
  Walk:           { min: 2.5, max: 6.5 },
  Hike:           { min: 4.5, max: 9.5 },
  MTB:            { min: 6.0, max: 14.0 },
  GravelRide:     { min: 6.0, max: 14.0 },
  Elliptical:     { min: 5.0, max: 10.0 },
  Tennis:         { min: 5.0, max: 11.0 },
  Padel:          { min: 6.0, max: 11.0 },
  Soccer:         { min: 7.0, max: 13.0 },
  WeightTraining: { min: 3.5, max: 6.0 },
  Yoga:           { min: 2.0, max: 4.0 },
};

/** Generic MET range for sports without a profile (former fixed scale). */
const GENERIC_MET_PROFILE = { min: 4.0, max: 9.0 };

/**
 * Pick the MET profile for a sport group: the first of its intervals.icu
 * types with a defined profile wins, else the generic 4.0-9.0 range.
 */
const sportMetProfile = (sportTypes) => {
  if (Array.isArray(sportTypes)) {
    for (const t of sportTypes) {
      if (SPORT_MET_PROFILES[t]) return SPORT_MET_PROFILES[t];
    }
  }
  return GENERIC_MET_PROFILE;
};

/**
 * Get MET and intensity metrics for a zone slider value.
 * Uses the provided zone definitions (defaults to zoneUtils HR zones).
 * MET is interpolated across a sport-specific range (SPORT_MET_PROFILES),
 * or the generic 4.0-9.0 range when the sport has no profile — it is an
 * approximate estimate, not an exact mapping from HR or power.
 * @param {number} zoneValue - Zone value from slider (1.0 - zones.length)
 * @param {Array} [zones] - Zone definitions from zoneUtils (or fallback DEFAULT_HR_ZONES)
 * @param {Array} [sportTypes] - intervals.icu types of the selected sport group
 * @returns {{ met: number, intensityFactor: number, effortLevel: string, zoneName: string, zoneLabel: string }}
 */
export const getZoneMetrics = (zoneValue, zones = DEFAULT_HR_ZONES, sportTypes = null) => {
  const maxZone = zones.length;
  if (maxZone < 1) {
    return { met: 0, intensityFactor: 0, effortLevel: 'moderate', zoneName: '', zoneLabel: '' };
  }
  const clamped = Math.min(maxZone, Math.max(1, zoneValue));
  const lowerIdx = Math.min(Math.floor(clamped) - 1, maxZone - 2);
  const upperIdx = lowerIdx + 1;
  const frac = clamped - Math.floor(clamped);

  const lowerZone = zones[lowerIdx];
  const upperZone = zones[upperIdx] || lowerZone;
  // Interpolate MET across the sport's zone-1 to top-zone range
  const profile = sportMetProfile(sportTypes);
  const metAtZone = (idx) => profile.min + (profile.max - profile.min) * (idx / (maxZone - 1 || 1));
  const met = metAtZone(lowerIdx) + (metAtZone(upperIdx) - metAtZone(lowerIdx)) * frac;

  // Map zone 1–N to intensityFactor 0–1
  const intensityFactor = Math.min(1, Math.max(0, (clamped - 1) / (maxZone - 1 || 1)));
  // Map to legacy effortLevel for backward compat
  const effortLevel = clamped <= 2 ? 'light' : clamped <= (maxZone * 0.6) ? 'moderate' : 'hard';
  // Display name from nearest integer zone
  const nearestZone = zones[Math.round(clamped) - 1] || zones[0];

  return { met: Math.round(met * 10) / 10, intensityFactor, effortLevel, zoneName: nearestZone.label, zoneLabel: nearestZone.name };
};

/**
 * Estimate kcal for an ad-hoc workout using FTP-based power calculation
 * @param {number} ftp - Functional Threshold Power in watts
 * @param {number} intensityPercent - Intensity as % of FTP (e.g. 75)
 * @param {number} durationMinutes - Duration in minutes
 * @returns {number} Estimated kcal burned
 */
export const estimateKcalFromPower = (ftp, intensityPercent, durationMinutes) => {
  if (!ftp || !intensityPercent || !durationMinutes) return 0;
  const avgWatts = ftp * (intensityPercent / 100);
  const durationSeconds = durationMinutes * 60;
  const workKj = (avgWatts * durationSeconds) / 1000;
  return workKjToKcal(workKj);
};

/**
 * Estimate kcal for an ad-hoc workout using MET values (no power data)
 * @param {number} weightKg - Athlete weight in kg
 * @param {string} effortLevel - 'light', 'moderate', or 'hard'
 * @param {number} durationMinutes - Duration in minutes
 * @param {number} metOverride - Optional custom MET value
 * @returns {number} Estimated kcal burned
 */
export const estimateKcalFromMET = (weightKg, effortLevel, durationMinutes, metOverride) => {
  if (!weightKg || !durationMinutes) return 0;
  const met = metOverride || DEFAULT_MET_VALUES[effortLevel] || DEFAULT_MET_VALUES.moderate;
  const durationHours = durationMinutes / 60;
  return Math.round(met * weightKg * durationHours);
};

/**
 * Map a zone-slider intensity factor (0-1, zone 1 → top zone) onto the
 * %FTP-equivalent intensity scale used by the power-based paths, so the
 * substrate curve treats the same relative effort identically regardless
 * of sport. Z1 → ~50% (recovery), mid zones → ~70-80% (endurance/tempo),
 * top zone → ~115% (anaerobic).
 * @param {number} intensityFactor - 0-1 zone position from getZoneMetrics
 * @returns {number} Equivalent %FTP intensity for estimateSubstrateOxidation
 */
export const zoneToIntensityPercent = (intensityFactor) =>
  Math.round(50 + 65 * Math.min(1, Math.max(0, intensityFactor || 0)));

/**
 * Estimate substrate oxidation (carb vs fat) based on workout intensity.
 * Based on research from Romijn et al. and Brooks & Mercier:
 * - At low intensity (~40-55% VO2max): ~40-50% carbs, ~50-60% fat
 * - At moderate intensity (~55-75% VO2max): ~55-70% carbs, ~30-45% fat
 * - At high intensity (~75-90% VO2max): ~70-85% carbs, ~15-30% fat
 * - At very high intensity (>90% VO2max): ~85-95% carbs, ~5-15% fat
 *
 * @param {number} totalKcal - Total kcal burned during workout
 * @param {number} intensityPercent - Intensity as % of FTP (for power-based sports), or null
 * @param {string|null} effortLevel - 'light', 'moderate', or 'hard' (for non-power sports), or null
 * @returns {Object} { carbPercent, fatPercent, carbGrams, fatGrams, carbKcal, fatKcal }
 */
export const estimateSubstrateOxidation = (totalKcal, intensityPercent = null, effortLevel = null) => {
  if (!totalKcal || totalKcal <= 0) return null;

  let carbPercent;

  if (intensityPercent !== null) {
    // FTP-based: map %FTP to approximate %VO2max carb oxidation
    // ~40% FTP → ~40% carbs, ~65% FTP → ~58% carbs, ~85% FTP → ~75% carbs, ~100% FTP → ~85% carbs, ~120% FTP → ~93% carbs
    if (intensityPercent <= 50) {
      carbPercent = 35 + (intensityPercent - 40) * 0.5;  // 35-40%
    } else if (intensityPercent <= 75) {
      carbPercent = 40 + (intensityPercent - 50) * 0.8;  // 40-60%
    } else if (intensityPercent <= 100) {
      carbPercent = 60 + (intensityPercent - 75) * 1.0;  // 60-85%
    } else {
      carbPercent = 85 + (intensityPercent - 100) * 0.5;  // 85-95%
    }
  } else if (effortLevel) {
    // MET-based effort level mapping
    switch (effortLevel) {
      case 'light':    carbPercent = 45; break;
      case 'moderate': carbPercent = 60; break;
      case 'hard':     carbPercent = 80; break;
      default:         carbPercent = 60;
    }
  } else {
    carbPercent = 60; // default moderate
  }

  carbPercent = Math.min(95, Math.max(30, carbPercent));
  const fatPercent = 100 - carbPercent;

  const carbKcal = Math.round(totalKcal * carbPercent / 100);
  const fatKcal = totalKcal - carbKcal;
  const carbGrams = Math.round(carbKcal / 4);
  const fatGrams = Math.round(fatKcal / 9);

  return {
    carbPercent: Math.round(carbPercent),
    fatPercent: Math.round(fatPercent),
    carbGrams,
    fatGrams,
    carbKcal,
    fatKcal
  };
};

/**
 * Get available sports from athlete sport settings as groups, plus a default "Workout" fallback.
 * Each sport setting group becomes one selectable option (e.g. "Ride" group, "Run" group).
 * @param {Array} sportSettings - Sport settings array from athlete profile
 * @returns {Array} Array of { key, label, ftp, hasPower, types } objects
 */
export const getAvailableSports = (sportSettings) => {
  const sports = [];

  if (sportSettings && Array.isArray(sportSettings)) {
    sportSettings.forEach((setting, idx) => {
      const types = setting.types && Array.isArray(setting.types) ? setting.types : [];
      // Use the first type as the group key, or fallback to index
      const groupKey = types[0] || `Sport${idx}`;
      // Use the setting's id or first type as the label
      const label = (groupKey).replace(/([A-Z])/g, ' $1').trim();
      sports.push({
        key: groupKey,
        label,
        ftp: setting.ftp || 0,
        indoorFtp: (setting.indoor_ftp > 0 ? setting.indoor_ftp : setting.ftp) || 0,
        hasPower: (setting.ftp || 0) > 0 || (setting.indoor_ftp || 0) > 0,
        types,
      });
    });
  }

  // Always add "Workout" as a catch-all for sports not in sportSettings
  sports.push({
    key: 'Workout',
    label: 'Workout',
    ftp: 0,
    hasPower: false,
    types: [],
  });

  return sports;
};
