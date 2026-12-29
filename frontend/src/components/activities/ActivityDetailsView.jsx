import { MapPin, Timer, Bike } from 'lucide-react';
import { intervalType } from '../../utils/plannedIntervals';
import ActivityChart from './ActivityChart';
import ActivityZoneBreakdown from './ActivityZoneBreakdown';
import ActivityMap from './ActivityMap';
import ActivityPowerCurve from './ActivityPowerCurve';
import PaceCurveChart from '../charts/PaceCurveChart';
import MainStatsGrid from './activityDetails/MainStatsGrid';
import IntervalsTable from './activityDetails/IntervalsTable';
import AchievementsSection from './activityDetails/AchievementsSection';
import RpeFeelSection from './activityDetails/RpeFeelSection';
import {
  isRunningType,
  isPaceSportType,
  effectiveFtp,
  formatPace,
  maxCadenceFromIntervals
} from './activityDetails/activityKind';

/**
 * Composition root for the activity detail view — derives what kind of
 * activity this is and hands each section the slice it renders.
 */
const ActivityDetailsView = ({ details, activity, formatDuration, athleteProfile }) => {
  const activityData = details.activity || {};
  const allIntervals = ((details.intervals || {}).icu_intervals || [])
    .map(i => ({ ...i, type: intervalType(i) }));
  const streams = details.streams || [];
  const mapData = details.mapData || {};
  const achievements = activityData.icu_achievements || [];
  const powerCurve = details.powerCurve || null;
  const paceCurve = details.paceCurve || null;

  const activityId = activity?.id;
  // Local Garmin activities carry "garmin_<id>" — the Intervals link would 404.
  const hasIntervalsId = activityId != null && /^\d+$/.test(String(activityId));
  const hasMap = Array.isArray(mapData.latlngs)
    && mapData.latlngs.filter(p => p && Array.isArray(p) && p.length >= 2
        && typeof p[0] === 'number' && typeof p[1] === 'number').length >= 2;

  const activityType = activityData.type || activity?.type || '';
  const isRunning = isRunningType(activityType);
  const isPaceSport = isPaceSportType(activityType);
  const ftp = effectiveFtp(activityData, activity, athleteProfile);
  const lthr = athleteProfile?.athlete?.lthr || null;

  const maxCadence = maxCadenceFromIntervals(allIntervals);
  const paceText = formatPace(activityData.pace);
  const workCount = allIntervals.filter(i => i.type === 'WORK').length;

  return (
    <div className="space-y-4 max-w-full overflow-hidden">
      {hasIntervalsId && (
        <div className="flex items-center justify-between bg-blue-50 rounded-lg p-3">
          <div className="flex items-center gap-2">
            <Bike className="h-5 w-5 text-blue-600" />
            <span className="text-sm text-blue-800">View full activity details</span>
          </div>
          <a
            href={`https://intervals.icu/activities/${activityId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800"
          >
            View on Intervals.icu →
          </a>
        </div>
      )}

      <RpeFeelSection activityData={activityData} />

      {hasMap && (
        <div className="bg-white sm:rounded-lg sm:shadow-sm p-2 sm:p-3">
          <h4 className="font-medium text-gray-900 mb-2 flex items-center gap-2">
            <MapPin className="h-4 w-4" />
            Route Map
            {activityData.distance > 0 && (
              <span className="text-sm text-gray-500 font-normal ml-auto">
                {(activityData.distance / 1000).toFixed(1)} km
              </span>
            )}
          </h4>
          <ActivityMap mapData={mapData} className="h-48 sm:h-64" />
        </div>
      )}

      <ActivityChart streams={streams} decoupling={activityData.decoupling} />
      <ActivityZoneBreakdown activity={activityData} athleteProfile={athleteProfile} streams={streams} />

      <MainStatsGrid
        activityData={activityData}
        isRunning={isRunning}
        isPaceSport={isPaceSport}
        maxCadence={maxCadence}
        paceText={paceText}
        formatDuration={formatDuration}
      />

      {powerCurve && <ActivityPowerCurve powerCurve={powerCurve} />}

      {isPaceSport && (
        <div className="bg-white rounded-lg p-4 shadow-sm">
          {paceCurve ? (
            <PaceCurveChart paceCurveHistory={[paceCurve]} />
          ) : (
            <div className="text-center py-4 text-gray-400">
              <Timer className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No pace curve data available</p>
              <p className="text-xs">Velocity data may be missing from streams</p>
            </div>
          )}
        </div>
      )}

      {allIntervals.length > 0 && (
        <IntervalsTable intervals={allIntervals} workCount={workCount} formatDuration={formatDuration} />
      )}

      {achievements.length > 0 && (
        <AchievementsSection
          achievements={achievements}
          ftp={ftp}
          lthr={lthr}
          rollingFtp={activityData.icu_rolling_ftp}
        />
      )}
    </div>
  );
};

export default ActivityDetailsView;
