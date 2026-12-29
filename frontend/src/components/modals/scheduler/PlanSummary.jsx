import { Calendar, Loader2 } from 'lucide-react';

const DAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Pre-generation summary of the training plan with the generate action.
 * Presentational — the config arrives as props.
 */
const PlanSummary = ({ trainingConfig, isGenerating, onBack, onGenerate }) => (
  <div className="space-y-6">
    <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
      <div className="flex items-center gap-3 mb-4">
        <Calendar className="h-6 w-6 text-blue-600" />
        <h3 className="text-lg font-semibold text-gray-900">Training Plan Summary</h3>
      </div>

      <div className="space-y-3 text-sm text-gray-700">
        <div>
          <span className="font-medium">Period:</span>
          <p className="text-gray-600">{trainingConfig.startDate} to {trainingConfig.endDate}</p>
        </div>

        <div>
          <span className="font-medium">Training days:</span>
          <p className="text-gray-600">
            {[...trainingConfig.workoutDays].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b)).join(', ')}
          </p>
        </div>

        <div>
          <span className="font-medium">Deload Week:</span>
          <p className="text-gray-600">
            {trainingConfig.deloadWeek?.enabled
              ? (() => {
                const buildWeeks = trainingConfig.deloadWeek.buildWeeks || 3;
                return trainingConfig.deloadWeek.position === 'end'
                  ? `End of period (${buildWeeks} build / 1 deload)`
                  : `Beginning of period (${buildWeeks} build / 1 deload)`;
              })()
              : 'Disabled'}
          </p>
        </div>

        {trainingConfig.weekParity && trainingConfig.weekParity !== 'all' && (
          <div>
            <span className="font-medium">Schedule frequency:</span>
            <p className="text-gray-600">
              {trainingConfig.weekParity === 'even' ? 'Even weeks only' : 'Odd weeks only'} (no progression)
            </p>
          </div>
        )}

        <div>
          <span className="font-medium">Hard categories per day:</span>
          {trainingConfig.daySpecificHardCategories && Object.keys(trainingConfig.daySpecificHardCategories).length > 0 ? (
            <div className="mt-2 space-y-1">
              {[...trainingConfig.hardDays]
                .sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b))
                .map(day => {
                  const dayCategories = trainingConfig.daySpecificHardCategories[day] || [];
                  return (
                    <div key={day} className="flex items-center gap-2">
                      <span className="font-medium text-gray-700">{day}:</span>
                      <span className="text-gray-600">
                        {dayCategories.length > 0 ? dayCategories.join(', ') : 'No categories selected'}
                      </span>
                    </div>
                  );
                })}
            </div>
          ) : (
            <p className="text-gray-600">
              {trainingConfig.hardCategories.length > 0 ? trainingConfig.hardCategories.join(', ') : 'None selected'}
            </p>
          )}
        </div>

      </div>
    </div>

    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
      <p className="text-sm text-gray-700">
        <strong>Note:</strong> Workouts will be generated automatically for all selected training days.
        Each workout will be within the min–max minutes you set for each day.
        Hard days get workouts from the categories selected for each specific day, while easy days get endurance workouts.
      </p>
    </div>

    <div className="flex justify-between items-center gap-2">
      <button
        onClick={onBack}
        className="px-3 sm:px-6 py-2 sm:py-3 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium text-sm sm:text-base"
      >
        ← Back
      </button>
      <button
        onClick={onGenerate}
        disabled={isGenerating}
        className="px-4 sm:px-8 py-2 sm:py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 sm:gap-2 transition-colors font-medium text-sm sm:text-lg"
      >
        {isGenerating ? (
          <>
            <Loader2 className="h-4 w-4 sm:h-5 sm:w-5 animate-spin" />
            <span className="hidden sm:inline">Generating workouts...</span>
            <span className="sm:hidden">Generating...</span>
          </>
        ) : (
          <>
            <Calendar className="h-4 w-4 sm:h-5 sm:w-5" />
            <span className="hidden sm:inline">Generate Workouts</span>
            <span className="sm:hidden">Generate</span>
          </>
        )}
      </button>
    </div>
  </div>
);

export default PlanSummary;
