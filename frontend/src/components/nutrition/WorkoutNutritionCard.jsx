import { Activity, ChevronDown, ChevronUp, Clock, Flame, TrendingUp, Utensils, Zap } from 'lucide-react';
import { formatDuration } from '../../utils/dataUtils';
import { parseWorkoutName } from '../../utils/workoutUtils';

/** One expandable workout row with its fueling plan — substrate usage,
 *  during-workout carbs, post-workout shake and recovery meal. */
const WorkoutNutritionCard = ({ item, itemKcal, normalizedIF, wType, macros, substrate, isCompleted, isExpanded, onToggle }) => (
  <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 overflow-hidden">
    {/* Workout header */}
    <button
      onClick={onToggle}
      className="w-full p-3 sm:p-4 flex items-center justify-between hover:bg-gray-50 transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className={`p-2 rounded-lg ${isCompleted ? 'bg-green-100' : 'bg-blue-100'}`}>
          <Activity className={`h-5 w-5 ${isCompleted ? 'text-green-600' : 'text-blue-600'}`} />
        </div>
        <div className="text-left min-w-0">
          <div className="font-medium text-gray-900 truncate">{parseWorkoutName(item.name).mainName}</div>
          {parseWorkoutName(item.name).shortDescription && (
            <div className="text-xs text-gray-500 truncate">{parseWorkoutName(item.name).shortDescription}</div>
          )}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-3 text-xs sm:text-sm text-gray-500">
            {item.moving_time > 0 && (
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {formatDuration(item.moving_time)}
              </span>
            )}
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${
              isCompleted ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'
            }`}>
              {isCompleted ? 'Completed' : 'Planned'}
            </span>
            <span className="text-xs capitalize text-gray-400 hidden sm:inline">{wType}</span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        {itemKcal > 0 && (
          <div className="text-right">
            <div className="text-lg font-bold text-rose-600">{isCompleted ? '' : '~'}{itemKcal}</div>
            <div className="text-xs text-gray-500">kcal</div>
          </div>
        )}
        {isExpanded ? <ChevronUp className="h-5 w-5 text-gray-400" /> : <ChevronDown className="h-5 w-5 text-gray-400" />}
      </div>
    </button>

    {/* Expanded nutrition details */}
    {isExpanded && (macros || substrate) && (
      <div className="border-t border-gray-100 p-3 sm:p-4 bg-gray-50 space-y-3 sm:space-y-4">
        {/* Substrate oxidation — estimated carb vs fat burn */}
        {substrate && (
          <div className="bg-purple-50 border border-purple-200 sm:rounded-lg p-2 sm:p-4">
            <h4 className="font-medium text-purple-800 mb-2 flex items-center gap-2 text-sm">
              <Flame className="h-4 w-4" />
              Estimated Fuel Usage {normalizedIF > 0 && <span className="text-xs font-normal text-purple-600">(Intensity Factor {Math.round(normalizedIF)}%)</span>}
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div className="text-center">
                <div className="text-xl font-bold text-amber-700">{substrate.carbGrams}g</div>
                <div className="text-xs text-gray-600">Carbohydrates ({substrate.carbPercent}%)</div>
                <div className="text-[10px] text-gray-400">{substrate.carbKcal} kcal</div>
              </div>
              <div className="text-center">
                <div className="text-xl font-bold text-emerald-700">{substrate.fatGrams}g</div>
                <div className="text-xs text-gray-600">Fat ({substrate.fatPercent}%)</div>
                <div className="text-[10px] text-gray-400">{substrate.fatKcal} kcal</div>
              </div>
            </div>
            <div className="mt-2 h-3 rounded-full overflow-hidden flex bg-gray-200">
              <div className="bg-amber-400 transition-all" style={{ width: `${substrate.carbPercent}%` }} />
              <div className="bg-emerald-400 transition-all" style={{ width: `${substrate.fatPercent}%` }} />
            </div>
            <div className="flex justify-between text-[10px] text-gray-400 mt-1">
              <span>Carbs {substrate.carbPercent}%</span>
              <span>Fat {substrate.fatPercent}%</span>
            </div>
          </div>
        )}

        {/* During Workout */}
        {macros && macros.during.applicable && (
          <div className="bg-yellow-50 border border-yellow-200 sm:rounded-lg p-2 sm:p-4">
            <h4 className="font-medium text-yellow-800 mb-2 flex items-center gap-2">
              <Zap className="h-4 w-4" />
              During Workout
            </h4>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-gray-600">Carbs:</span>
                <span className="font-semibold text-gray-900 ml-1">{macros.during.carbsGrams}g</span>
                <span className="text-gray-500 ml-1">({macros.during.carbsKcal} kcal)</span>
              </div>
              <div>
                <span className="text-gray-600">Rate:</span>
                <span className="font-semibold text-gray-900 ml-1">{macros.during.carbsPerHour}g/h</span>
              </div>
            </div>
            <p className="text-xs text-yellow-700 mt-2">
              Start drinking/fueling after 15 min. Use gels, energy drinks, or bars.
            </p>
          </div>
        )}

        {/* Post-Workout (0-30 min) */}
        {macros && (
        <div className="bg-green-50 border border-green-200 sm:rounded-lg p-2 sm:p-4">
          <h4 className="font-medium text-green-800 mb-2 flex items-center gap-2 text-sm">
            <TrendingUp className="h-4 w-4" />
            Post-Workout (0-30 min)
          </h4>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <span className="text-gray-600">Carbs:</span>
              <span className="font-semibold text-gray-900 ml-1">{macros.postWorkout.carbsGrams}g</span>
              <span className="text-gray-500 ml-1">({macros.postWorkout.carbsKcal} kcal)</span>
            </div>
            <div>
              <span className="text-gray-600">Protein:</span>
              <span className="font-semibold text-gray-900 ml-1">{macros.postWorkout.proteinGrams}g</span>
              <span className="text-gray-500 ml-1">({macros.postWorkout.proteinKcal} kcal)</span>
            </div>
          </div>
          <p className="text-xs text-green-700 mt-2">
            Recovery shake or snack with ~{macros.postWorkout.totalKcal} kcal total.
          </p>
        </div>
        )}

        {/* Recovery Meal (1-2h) */}
        {macros && (
        <div className="bg-blue-50 border border-blue-200 sm:rounded-lg p-2 sm:p-4">
          <h4 className="font-medium text-blue-800 mb-2 flex items-center gap-2 text-sm">
            <Utensils className="h-4 w-4" />
            Recovery Meal (1-2h after)
          </h4>
          <div className="grid grid-cols-3 gap-3 text-sm">
            <div>
              <span className="text-gray-600">Carbs:</span>
              <span className="font-semibold text-gray-900 ml-1">{macros.recoveryMeal.carbsGrams}g</span>
            </div>
            <div>
              <span className="text-gray-600">Protein:</span>
              <span className="font-semibold text-gray-900 ml-1">{macros.recoveryMeal.proteinGrams}g</span>
            </div>
            <div>
              <span className="text-gray-600">Fat:</span>
              <span className="font-semibold text-gray-900 ml-1">{macros.recoveryMeal.fatGrams}g</span>
            </div>
          </div>
          <p className="text-xs text-blue-700 mt-2">
            Full meal with ~{macros.recoveryMeal.totalKcal} kcal. E.g. rice/pasta + chicken/fish.
          </p>
        </div>
        )}

        {/* Summary bar */}
        {macros && (
        <div className="bg-white border border-gray-200 sm:rounded-lg p-2 sm:p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-gray-600">Workout calorie burn:</span>
            <span className="font-bold text-rose-600">{macros.workoutKcal} kcal</span>
          </div>
          {macros.during.applicable && (
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="text-gray-600">Intake during workout:</span>
              <span className="font-semibold text-yellow-600">{macros.during.carbsKcal} kcal</span>
            </div>
          )}
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-gray-600">Post + Recovery meal:</span>
            <span className="font-semibold text-green-600">{macros.postWorkout.totalKcal + macros.recoveryMeal.totalKcal} kcal</span>
          </div>
          <div className="flex items-center justify-between text-xs sm:text-sm pt-1.5 border-t border-gray-100">
            <span className="text-gray-700 font-medium">Total nutrition intake:</span>
            <span className="font-bold text-green-700">{macros.totalRecoveryKcal} kcal</span>
          </div>
        </div>
        )}
      </div>
    )}

    {/* Collapsed hint when no macros but has kcal */}
    {isExpanded && !macros && !substrate && (
      <div className="border-t border-gray-100 p-4 bg-gray-50 text-center text-gray-500 text-sm">
        No power/energy data available for this workout to calculate nutrition recommendations.
      </div>
    )}
  </div>
);

export default WorkoutNutritionCard;
