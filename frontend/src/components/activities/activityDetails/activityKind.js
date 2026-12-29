import { isIndoorActivity } from '../../../utils/zoneUtils';

/** Sport classification and display derivations shared by the detail sections. */

export function isRunningType(activityType) {
  if (!activityType) return false;
  const t = activityType.toLowerCase();
  return t.includes('run') || t.includes('trail') || t.includes('hike') || t === 'virtualrun';
}

// Sports where pace-per-km is a meaningful metric (running plus distance-
// paced sports like Nordic skiing — Intervals sets pace for these too).
export function isPaceSportType(activityType) {
  if (isRunningType(activityType)) return true;
  if (!activityType) return false;
  const t = activityType.toLowerCase();
  return t.includes('ski') || t.includes('snowshoe') || t === 'walk' || t === 'rollerski';
}

/** FTP to compare achievements against — indoor activities use the indoor
 *  FTP when one is configured, since that is what the effort measured. */
export function effectiveFtp(activityData, activity, athleteProfile) {
  const sportSettings = athleteProfile?.athlete?.sportSettings?.[0] || {};
  const indoor = isIndoorActivity(activityData) || isIndoorActivity(activity);
  return (indoor && sportSettings.indoor_ftp > 0 ? sportSettings.indoor_ftp : sportSettings.ftp)
    || athleteProfile?.athlete?.ftp;
}

/** intervals.icu stores pace as m/s; display wants min:sec per km. */
export function formatPace(paceMetersPerSecond) {
  if (!paceMetersPerSecond || paceMetersPerSecond <= 0) return null;
  const secondsPerKm = 1000 / paceMetersPerSecond;
  const minutes = Math.floor(secondsPerKm / 60);
  const seconds = Math.round(secondsPerKm % 60);
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/** Max cadence lives on the intervals, not the activity object. */
export function maxCadenceFromIntervals(intervals) {
  if (!Array.isArray(intervals) || intervals.length === 0) return 0;
  const values = intervals.map(i => i.max_cadence || 0).filter(c => c > 0);
  return values.length > 0 ? Math.max(...values) : 0;
}
