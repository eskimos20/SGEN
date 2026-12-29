import { Flame } from 'lucide-react';
import { ACTIVITY_LEVELS } from '../../utils/nutrition/energy';
import { formatHoursMinutes } from '../../utils/dataUtils';

/** BMR/TDEE/exercise/total overview plus the athlete stats row and the
 *  PAL activity-level selector (auto-detected unless overridden). */
const EnergyBalanceCard = ({
  bmr, tdee, totalExerciseKcal, totalDailyNeed,
  weight, heightCm, age, sex, weeklyHours,
  activityLevel, autoActivityLevel, activityLevelOverride, setActivityLevelOverride,
}) => (
  <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
    <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
      <Flame className="h-5 w-5 text-orange-500" />
      Daily Energy Balance
    </h2>

    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4 mb-4 sm:mb-6">
      <div className="bg-orange-50 sm:rounded-lg p-2 sm:p-3 text-center">
        <div className="text-2xl font-bold text-orange-700">{bmr || '-'}</div>
        <div className="text-xs text-orange-600 font-medium">BMR (kcal)</div>
        <div className="text-[10px] text-gray-500 mt-1">Mifflin-St Jeor</div>
      </div>
      <div className="bg-amber-50 sm:rounded-lg p-2 sm:p-3 text-center">
        <div className="text-2xl font-bold text-amber-700">{tdee || '-'}</div>
        <div className="text-xs text-amber-600 font-medium">TDEE (kcal)</div>
        <div className="text-[10px] text-gray-500 mt-1">Base daily need</div>
      </div>
      <div className="bg-rose-50 sm:rounded-lg p-2 sm:p-3 text-center">
        <div className="text-2xl font-bold text-rose-700">{totalExerciseKcal || '-'}</div>
        <div className="text-xs text-rose-600 font-medium">Exercise (kcal)</div>
        <div className="text-[10px] text-gray-500 mt-1">Today's training</div>
      </div>
      <div className="bg-green-50 sm:rounded-lg p-2 sm:p-3 text-center">
        <div className="text-2xl font-bold text-green-700">{totalDailyNeed || '-'}</div>
        <div className="text-xs text-green-600 font-medium">Total Need (kcal)</div>
        <div className="text-[10px] text-gray-500 mt-1">TDEE + Exercise</div>
      </div>
    </div>

    {/* Athlete stats row */}
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs sm:text-sm text-gray-600 border-t border-gray-100 pt-3 sm:pt-4">
      {weight > 0 && <span>Weight: <strong>{weight} kg</strong></span>}
      {heightCm > 0 && <span>Height: <strong>{heightCm} cm</strong></span>}
      {age && <span>Age: <strong>{age} yr</strong></span>}
      <span>Sex: <strong>{sex === 'female' ? 'Female' : 'Male'}</strong></span>
      <span>Weekly hours: <strong>{formatHoursMinutes(weeklyHours, true)}</strong></span>
    </div>

    {/* Activity level selector */}
    <div className="mt-4 pt-4 border-t border-gray-100">
      <label className="text-sm font-medium text-gray-700 mb-2 block">Activity Level (PAL)</label>
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {ACTIVITY_LEVELS.map(level => (
          <button
            key={level.key}
            onClick={() => setActivityLevelOverride(level.key === autoActivityLevel ? null : level.key)}
            className={`px-2 py-2 rounded-lg text-xs font-medium transition-colors border ${
              activityLevel === level.key
                ? 'bg-primary-600 text-white border-primary-600'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
            title={level.description}
          >
            <div>{level.label}</div>
            <div className="text-[10px] opacity-75">×{level.factor}</div>
            {level.key === autoActivityLevel && !activityLevelOverride && (
              <div className="text-[10px] mt-0.5 opacity-75">Auto</div>
            )}
          </button>
        ))}
      </div>
    </div>
  </div>
);

export default EnergyBalanceCard;
