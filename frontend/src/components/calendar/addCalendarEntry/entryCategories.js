export const SPORT_TYPES = [
  'Ride', 'Run', 'Swim', 'Walk', 'WeightTraining', 'Hike', 'AlpineSki',
  'BackcountrySki', 'Canoeing', 'Crossfit', 'Elliptical', 'Golf', 'Handcycle',
  'IceSkate', 'InlineSkate', 'Kayaking', 'Kitesurf', 'NordicSki', 'RockClimbing',
  'RollerSki', 'Rowing', 'Snowboard', 'Snowshoe', 'Soccer', 'StairStepper',
  'StandUpPaddling', 'Surfing', 'VirtualRide', 'VirtualRun', 'Wheelchair',
  'Windsurf', 'Yoga', 'Other'
];

export const SUB_TYPES = ['None', 'Long', 'Recovery', 'Interval', 'Race', 'Tempo', 'Threshold', 'Sprint'];

export const ACCEPTED_EXTENSIONS = '.fit,.tcx,.gpx,.zip,.gz';

export const CATEGORY_LABELS = {
  WORKOUT: 'Workout',
  NOTE: 'Note',
  RACE_A: 'A Race',
  RACE_B: 'B Race',
  RACE_C: 'C Race',
  HOLIDAY: 'Holiday',
  SICK: 'Sick',
  INJURED: 'Injured',
  SEASON_START: 'Season',
  WELLNESS: 'Wellness Data',
};

export const isWorkoutCategory = (cat) => cat === 'WORKOUT';

export const isRaceCategory = (cat) =>
  ['RACE_A', 'RACE_B', 'RACE_C'].includes(cat);

export const isDateRangeCategory = (cat) =>
  ['HOLIDAY', 'SICK', 'INJURED', 'NOTE'].includes(cat);

/** "1:30:00" / "90:00" / "90" style input to seconds — null when unparsable. */
export const parseDurationToSeconds = (str) => {
  if (!str || !str.trim()) return null;
  const parts = str.trim().split(':').map(Number);
  if (parts.some(isNaN)) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0] * 60;
  return null;
};
