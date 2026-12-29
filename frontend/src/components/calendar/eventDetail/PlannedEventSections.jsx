import WorkoutChart from '../../workout/WorkoutChart';
import WorkoutZoneDistribution from '../../workout/WorkoutZoneDistribution';
import WorkoutStats from '../../workout/WorkoutStats';
import { getSportSettingsForType, getEffectiveFtp, isIndoorActivity } from '../../../utils/zoneUtils';

/** Effective FTP for the event — indoor FTP when the event is indoor
 *  and one is configured. Shared by every planned-event section. */
function ftpForEvent(selectedEvent, athleteProfile) {
  const activityType = selectedEvent.workout_doc?.sport_type || selectedEvent.activityType
    || selectedEvent.sport_type || selectedEvent.type || 'Cycling';
  const isRun = activityType === 'Running' || activityType === 'Run' || activityType === 'run';
  const sportKey = isRun ? 'Run' : 'Ride';
  const sportSetting = athleteProfile?.sportSettings?.find(s =>
    s.types && s.types.some(t => t === sportKey)
  );
  return getEffectiveFtp(sportSetting, isIndoorActivity(selectedEvent));
}

/**
 * Zone distribution, workout profile chart and stats for a planned
 * (not yet completed) event with a workout_doc.
 */
const PlannedEventSections = ({ selectedEvent, athleteProfile }) => {
  const sportSettings = getSportSettingsForType(
    athleteProfile?.sportSettings,
    selectedEvent.type || 'Ride'
  );
  const ftp = ftpForEvent(selectedEvent, athleteProfile);

  const activityType = selectedEvent.workout_doc?.sport_type || selectedEvent.activityType
    || selectedEvent.sport_type || selectedEvent.type || 'Cycling';
  const isRun = activityType === 'Running' || activityType === 'Run' || activityType === 'run';
  const hasPaceSteps = selectedEvent.workout_doc?.steps?.some(s => s.pace);
  const usePace = selectedEvent.target === 'PACE' || selectedEvent.workout_doc?.target === 'PACE' || (isRun && hasPaceSteps);
  const thresholdPace = selectedEvent.workout_doc?.threshold_pace || sportSettings?.thresholdPace || 0;
  const paceUnits = selectedEvent.workout_doc?.pace_units || sportSettings?.paceUnits || 'MINS_KM';

  return (
    <>
      {selectedEvent.workout_doc && (
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-gray-700 mb-2">Zone Distribution</h3>
          <WorkoutZoneDistribution
            workoutDoc={selectedEvent.workout_doc}
            totalTime={selectedEvent.moving_time}
          />
        </div>
      )}

      {selectedEvent.workout_doc?.steps && (
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-gray-700 mb-2">Workout Profile</h3>
          <WorkoutChart
            workoutDoc={selectedEvent.workout_doc}
            ftp={ftp}
            height="h-32"
            showTooltip={true}
            usePace={usePace}
            thresholdPace={thresholdPace}
            paceUnits={paceUnits}
          />
        </div>
      )}

      {selectedEvent.workout_doc?.steps && ftp && (
        <div className="mb-6">
          <WorkoutStats workoutDoc={selectedEvent.workout_doc} ftp={ftp} />
        </div>
      )}
    </>
  );
};

export default PlannedEventSections;
