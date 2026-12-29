const FEEL_MAP = {
  1: { emoji: '💪', label: 'Strong' },
  2: { emoji: '😊', label: 'Good' },
  3: { emoji: '😐', label: 'Normal' },
  4: { emoji: '😕', label: 'Poor' },
  5: { emoji: '😩', label: 'Weak' },
};

const rpeBadgeColor = (rpe) => {
  if (rpe <= 3) return 'bg-green-500';
  if (rpe <= 5) return 'bg-yellow-500';
  if (rpe <= 7) return 'bg-orange-500';
  return 'bg-red-500';
};

/** RPE badge, feel emoji and the user's own notes for the activity. */
const RpeFeelSection = ({ activityData }) => {
  if (!activityData.icu_rpe && !activityData.feel && !activityData.description) return null;

  return (
    <div className="bg-white sm:rounded-lg sm:shadow-sm p-3 sm:p-4">
      {(activityData.icu_rpe || activityData.feel) && (
        <div className="flex items-center gap-4 mb-2">
          {activityData.icu_rpe > 0 && (
            <span className="inline-flex items-center gap-1.5 text-sm text-gray-600">
              <span className="font-medium">RPE</span>
              <span className={`px-2 py-0.5 rounded-full text-white text-xs font-bold ${rpeBadgeColor(activityData.icu_rpe)}`}>
                {activityData.icu_rpe}
              </span>
            </span>
          )}
          {activityData.feel > 0 && FEEL_MAP[activityData.feel] && (
            <span className="inline-flex items-center gap-1.5 text-sm text-gray-600">
              <span>{FEEL_MAP[activityData.feel].emoji}</span>
              <span>{FEEL_MAP[activityData.feel].label}</span>
            </span>
          )}
        </div>
      )}
      {activityData.description && (
        <p className="text-sm text-gray-700 whitespace-pre-wrap">{activityData.description}</p>
      )}
    </div>
  );
};

export default RpeFeelSection;
