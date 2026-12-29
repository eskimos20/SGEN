/** Static quick-start steps; the first step collapses into a confirmation
 *  once Intervals.icu is connected. */
const QuickStartGuide = ({ hasIntervalsConfig }) => (
  <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
    <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Start Guide</h2>
    {hasIntervalsConfig ? (
      <div className="flex items-start gap-3 mb-4 text-gray-600">
        <span className="flex-shrink-0 w-6 h-6 bg-green-100 text-green-700 rounded-full flex items-center justify-center text-sm font-medium">✓</span>
        <span>Your Intervals.icu is connected! Provider sync settings live under <strong>Profile</strong>.</span>
      </div>
    ) : (
      <ol className="space-y-3 text-gray-600 mb-4">
        <li className="flex items-start gap-3">
          <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-sm font-medium">1</span>
          <span>Go to <strong>Profile</strong> and add your Intervals.icu API key and Athlete ID</span>
        </li>
        <li className="flex items-start gap-3">
          <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-sm font-medium">2</span>
          <span>Click <strong>Test Connection</strong> to verify your Intervals.icu account, then save</span>
        </li>
      </ol>
    )}
    <ol className="space-y-3 text-gray-600">
      <li className="flex items-start gap-3">
        <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-sm font-medium">3</span>
        <span>Go to <strong>Statistics</strong> to add <strong>Sports</strong>, map activity types, and set LTHR, max HR, and heart rate / power zones</span>
      </li>
      <li className="flex items-start gap-3">
        <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-sm font-medium">4</span>
        <span>Connect <strong>Garmin</strong> directly in Profile to sync new activities automatically — or run the <strong>import</strong> on Statistics to pull your history from Intervals.icu</span>
      </li>
      <li className="flex items-start gap-3">
        <span className="flex-shrink-0 w-6 h-6 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center text-sm font-medium">5</span>
        <span>Optional: Add <strong>OpenAI</strong> credentials in Profile for AI-powered analysis</span>
      </li>
    </ol>
  </div>
);

export default QuickStartGuide;
