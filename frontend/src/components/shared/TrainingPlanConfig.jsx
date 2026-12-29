import ActivityTypeFtpSelector from './ActivityTypeFtpSelector';
import { Calendar, Clock, ArrowRight, X } from 'lucide-react';
import { useLockBodyScroll } from '../../utils/modalScrollLock';
import { useTrainingPlanConfig } from './trainingPlan/useTrainingPlanConfig';
import DeloadSection from './trainingPlan/DeloadSection';
import ScheduleSection from './trainingPlan/ScheduleSection';

/**
 * Training configuration modal — composes the activity/FTP selector, the
 * training period, deload settings and the weekly schedule. All form
 * state lives in useTrainingPlanConfig.
 */
const TrainingPlanConfig = ({ onComplete, onCancel, initialConfig, athleteProfile }) => {
  // Lock background scroll when modal is open
  useLockBodyScroll(true);

  const {
    config, setConfig, isLoading, expandedDays, hardCategoriesForDay,
    getFtpStatus, toggleDay, updateDeloadWeek, handleDeloadToggle, handleWeekParityChange,
    toggleDayExpanded, handleMinutesRangeChange, toggleHardEasy, toggleDayCategory,
    toggleProgressiveWeekLoad, handleSubmit
  } = useTrainingPlanConfig(initialConfig, athleteProfile, onComplete);

  const weekParitySelected = !config.deloadWeek?.enabled && (config.weekParity === 'even' || config.weekParity === 'odd');

  const ftpStatus = getFtpStatus(config.activityType);
  const cyclingFtpStatus = getFtpStatus('Cycling');
  const runningFtpStatus = getFtpStatus('Running');

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl h-[85vh] sm:h-auto sm:max-h-[90vh] flex flex-col overflow-hidden rounded-t-2xl sm:rounded-t-xl">
        {/* Header - Sticky */}
        <div className="sticky top-0 bg-white border-b border-gray-200 p-3 sm:p-6 sm:rounded-t-xl z-10">
          <div className="flex items-center gap-3">
            <div className="bg-gray-100 p-2 sm:p-3 rounded-xl">
              <Calendar className="h-5 w-5 sm:h-6 sm:w-6 text-gray-700" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-lg sm:text-2xl font-bold text-gray-900 truncate">Training Configuration</h2>
              <p className="text-gray-600 text-xs sm:text-sm truncate">Configure your training schedule</p>
            </div>
            <button
              onClick={onCancel}
              className="p-2 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors flex-shrink-0"
              title="Close"
            >
              <X className="h-5 w-5 sm:h-6 sm:w-6 text-gray-600" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-white pb-20 sm:pb-24">
          {/* Activity Type */}
          <div className="bg-blue-50 rounded-xl p-3 sm:p-4 border-0 sm:border sm:border-blue-200 -mx-4 sm:mx-0 px-4 sm:px-5">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <ActivityTypeFtpSelector
                  config={config}
                  setConfig={setConfig}
                  getFtpStatus={getFtpStatus}
                  cyclingFtpStatus={cyclingFtpStatus}
                  runningFtpStatus={runningFtpStatus}
                  ftpStatus={ftpStatus}
                />
              </div>
            </div>
          </div>

          {/* Date Range */}
          <div className="bg-gray-50 rounded-xl p-3 sm:p-5 border-0 sm:border sm:border-gray-200 -mx-4 sm:mx-0 px-4 sm:px-5">
            <h3 className="text-base sm:text-lg font-semibold text-gray-800 mb-3 sm:mb-4 flex items-center gap-2">
              <Clock className="h-5 w-5 text-blue-600" />
              Training Period
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              <div>
                <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                  Start Date
                </label>
                <input
                  type="date"
                  value={config.startDate}
                  onChange={(e) => setConfig(prev => ({ ...prev, startDate: e.target.value }))}
                  className="w-full px-1 sm:px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all bg-white text-xs sm:text-base"
                  style={{ minHeight: '40px', colorScheme: 'light' }}
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                  End Date
                </label>
                <input
                  type="date"
                  value={config.endDate}
                  onChange={(e) => setConfig(prev => ({ ...prev, endDate: e.target.value }))}
                  className="w-full px-1 sm:px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all bg-white text-xs sm:text-base"
                  style={{ minHeight: '40px', colorScheme: 'light' }}
                />
              </div>
            </div>
          </div>

          <DeloadSection
            config={config}
            weekParitySelected={weekParitySelected}
            onDeloadToggle={handleDeloadToggle}
            onDeloadPatch={updateDeloadWeek}
            onWeekParityChange={handleWeekParityChange}
            onProgressiveToggle={toggleProgressiveWeekLoad}
          />

          <ScheduleSection
            config={config}
            expandedDays={expandedDays}
            hardCategoriesForDay={hardCategoriesForDay}
            onToggleDay={toggleDay}
            onToggleDayExpanded={toggleDayExpanded}
            onToggleHardEasy={toggleHardEasy}
            onMinutesRangeChange={handleMinutesRangeChange}
            onToggleDayCategory={toggleDayCategory}
          />
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-gray-50 border-t border-gray-200 p-3 sm:p-4 sm:rounded-b-2xl">
          <div className="flex flex-row justify-end gap-2">
            <button
              onClick={onCancel}
              className="px-3 sm:px-4 py-2 border border-gray-300 rounded-lg text-gray-700 bg-white hover:bg-gray-100 transition-colors font-medium text-xs sm:text-sm"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={isLoading || !ftpStatus.hasFtp}
              title={!ftpStatus.hasFtp ? 'No FTP set for selected sport – set FTP in your profile first' : ''}
              className="px-3 sm:px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-semibold flex items-center gap-1.5 disabled:opacity-50 text-xs sm:text-sm"
            >
              Next
              <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TrainingPlanConfig;
