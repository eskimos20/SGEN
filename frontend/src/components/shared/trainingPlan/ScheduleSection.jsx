import { Clock, Zap, ChevronDown, ChevronUp } from 'lucide-react';
import RangeSlider from '../../ui/RangeSlider';
import { WEEK_DAYS, HARD_CATEGORY_OPTIONS } from './constants';

/**
 * The per-week workout schedule: day selection, duration range and
 * hard/easy categories. Presentational — state lives in the parent hook.
 */
const ScheduleSection = ({ config, expandedDays, hardCategoriesForDay,
                           onToggleDay, onToggleDayExpanded, onToggleHardEasy,
                           onMinutesRangeChange, onToggleDayCategory }) => (
  <div className="bg-gray-50 rounded-xl p-3 sm:p-5 border-0 sm:border sm:border-gray-200 -mx-4 sm:mx-0 px-4 sm:px-5">
    <h3 className="text-base sm:text-lg font-semibold text-gray-800 mb-3 sm:mb-4 flex items-center gap-2">
      <Zap className="h-5 w-5 text-blue-600" />
      Workout Schedule
    </h3>
    <p className="text-xs sm:text-sm text-gray-600 mb-3 sm:mb-4">
      Select days and adjust minutes with the slider
    </p>

    <div className="space-y-3">
      {WEEK_DAYS.map(day => (
        <WorkoutDayRow
          key={day.key}
          day={day}
          config={config}
          isExpanded={expandedDays.has(day.key)}
          dayCategories={hardCategoriesForDay[day.key] || []}
          onToggleDay={onToggleDay}
          onToggleExpanded={onToggleDayExpanded}
          onToggleHardEasy={onToggleHardEasy}
          onMinutesRangeChange={onMinutesRangeChange}
          onToggleCategory={onToggleDayCategory}
        />
      ))}
    </div>
  </div>
);

const WorkoutDayRow = ({ day, config, isExpanded, dayCategories, onToggleDay,
                         onToggleExpanded, onToggleHardEasy, onMinutesRangeChange, onToggleCategory }) => {
  const isWorkoutDay = config.workoutDays.includes(day.key);
  const isHardDay = config.hardDays.includes(day.key);
  const minutes = config.dailyMinutes[day.key] || 0;
  const minMinutes = config.dailyMinutesMin[day.key] || 0;

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden transition-all">
      <div className="flex items-center gap-2 p-3 bg-gray-50">
        <button
          onClick={() => onToggleDay(day.key, 'workout')}
          className={`w-14 flex-shrink-0 px-2 py-2 rounded-lg border-2 transition-all font-medium text-sm ${
            isWorkoutDay
              ? 'bg-blue-600 border-blue-600 text-white shadow-md'
              : 'bg-white border-gray-300 text-gray-600 hover:border-blue-400'
          }`}
        >
          {day.label}
        </button>

        {isWorkoutDay && (
          <>
            <button
              onClick={() => onToggleExpanded(day.key)}
              className="flex items-center gap-1.5 bg-white px-2 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors flex-1 min-w-0"
            >
              <Clock className="h-4 w-4 text-gray-500 flex-shrink-0" />
              <span className="font-medium text-gray-800 text-xs sm:text-sm flex-1 text-center whitespace-nowrap leading-tight">{minMinutes}–{minutes} min</span>
              {isExpanded ? (
                <ChevronUp className="hidden sm:block h-4 w-4 text-gray-600 flex-shrink-0" />
              ) : (
                <ChevronDown className="hidden sm:block h-4 w-4 text-gray-600 flex-shrink-0" />
              )}
            </button>

            <button
              onClick={() => onToggleHardEasy(day.key)}
              className={`w-14 flex-shrink-0 px-2 py-2 rounded-lg border transition-all text-sm font-medium text-center ${
                isHardDay
                  ? 'bg-orange-500 border-orange-500 text-white'
                  : 'bg-green-500 border-green-500 text-white'
              }`}
            >
              {isHardDay ? 'Hard' : 'Easy'}
            </button>
          </>
        )}
      </div>

      {isWorkoutDay && isExpanded && (
        <div className="p-3 sm:p-4 bg-white border-t border-gray-200">
          <div className="space-y-4">
            <div>
              <RangeSlider
                min={0}
                max={360}
                valueMin={minMinutes}
                valueMax={minutes}
                onChange={(range) => onMinutesRangeChange(day.key, range)}
                step={5}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => onMinutesRangeChange(day.key, { min: Math.max(0, minMinutes - 5), max: Math.max(0, minutes - 5) })}
                className="px-3 py-1 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm font-medium transition-colors"
              >
                -5 min
              </button>
              <button
                onClick={() => onMinutesRangeChange(day.key, { min: Math.max(0, minMinutes - 15), max: Math.max(0, minutes - 15) })}
                className="px-3 py-1 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm font-medium transition-colors"
              >
                -15 min
              </button>
              <button
                onClick={() => onMinutesRangeChange(day.key, { min: Math.min(360, minMinutes + 5), max: Math.min(360, minutes + 5) })}
                className="px-3 py-1 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm font-medium transition-colors"
              >
                +5 min
              </button>
              <button
                onClick={() => onMinutesRangeChange(day.key, { min: Math.min(360, minMinutes + 15), max: Math.min(360, minutes + 15) })}
                className="px-3 py-1 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm font-medium transition-colors"
              >
                +15 min
              </button>
            </div>

            {isHardDay && (
              <div className="pt-3 border-t border-gray-200">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Hard Categories for {day.label}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {HARD_CATEGORY_OPTIONS.map(cat => (
                    <button
                      key={cat.key}
                      onClick={() => onToggleCategory(day.key, cat.key)}
                      className={`px-2 sm:px-3 py-2 rounded-lg border transition-all text-sm font-medium ${
                        dayCategories.includes(cat.key)
                          ? 'bg-orange-500 border-orange-500 text-white'
                          : 'bg-white border-gray-300 text-gray-600 hover:border-orange-400'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ScheduleSection;
