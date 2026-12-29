import { CheckCircle } from 'lucide-react';

/**
 * Post-generation summary: totals per week and the generated workout
 * list. Presentational — the schedule arrives as props.
 */
const GeneratedSummary = ({ generatedSchedule }) => (
  <div className="space-y-6">
    <div className="bg-green-50 border border-green-200 rounded-lg p-6">
      <div className="flex items-center gap-3 mb-4">
        <CheckCircle className="h-6 w-6 text-green-600" />
        <h3 className="text-lg font-semibold text-gray-900">Workouts Generated!</h3>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-4 text-center mb-4">
        <div className="bg-white rounded-lg p-4">
          <div className="text-3xl font-bold text-gray-900">{generatedSchedule.summary.totalWorkouts}</div>
          <div className="text-sm text-gray-600">Total workouts</div>
        </div>
        <div className="bg-white rounded-lg p-4">
          <div className="text-3xl font-bold text-red-600">{generatedSchedule.summary.hardDays}</div>
          <div className="text-sm text-gray-600">Hard days</div>
        </div>
        <div className="bg-white rounded-lg p-4">
          <div className="text-3xl font-bold text-blue-600">{generatedSchedule.summary.easyDays}</div>
          <div className="text-sm text-gray-600">Easy days</div>
        </div>
      </div>

      <div className="bg-white rounded-lg p-4">
        <h4 className="font-medium text-gray-900 mb-2">Minutes per week:</h4>
        <div className="space-y-1 text-sm">
          {Object.entries(generatedSchedule.summary.weeklyTotals).map(([week, minutes]) => {
            const hours = (minutes / 60).toFixed(1);
            return (
              <div key={week} className="flex justify-between items-center">
                <span className="text-gray-600">{week}:</span>
                <span className="font-medium text-gray-900">
                  {Math.round(minutes)} min ({hours}h)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>

    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
      <h4 className="font-medium text-gray-900 mb-3">Generated Workouts:</h4>
      <div className="space-y-2 max-h-96 overflow-y-auto">
        {generatedSchedule.events.map((event, idx) => (
          <div key={idx} className="bg-white rounded-lg p-3 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-gray-900">{event.name}</div>
                <div className="text-xs text-gray-500">
                  {new Date(event.start_date_local).toLocaleDateString('sv-SE', {
                    weekday: 'short',
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric'
                  })}
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-medium text-gray-700">
                  {Math.round(event.moving_time / 60)} min
                </div>
                {event.icu_training_load && (
                  <div className="text-xs text-gray-500">
                    Load: {Math.round(event.icu_training_load)}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>

    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
      <p className="text-sm text-gray-700">
        Workouts have been added as preview in the calendar. Go to the calendar to review the workouts and regenerate some if needed.
        When satisfied, use the <strong>"Commit Schedule"</strong> button in the calendar to upload the workouts to intervals.icu.
      </p>
    </div>
  </div>
);

export default GeneratedSummary;
