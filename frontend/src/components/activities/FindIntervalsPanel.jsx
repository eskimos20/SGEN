import { useState, forwardRef, useImperativeHandle } from 'react';
import { Search, Loader2, ChevronDown, ChevronUp, X } from 'lucide-react';
import NumberInput from '../shared/NumberInput';
import RangeSlider from '../ui/RangeSlider';
import { useCalendar } from '../../context/CalendarContext';
import { availablePlans } from '../../utils/plannedIntervals';
import { parseStreamSeries, buildChartData, formatDurationLabel } from './findIntervals/intervalUtils';
import { useIntervalSearch } from './findIntervals/useIntervalSearch';
import EffortChart from './findIntervals/EffortChart';
import EffortTable from './findIntervals/EffortTable';

const intervalCls = "w-20 px-2 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm text-center";
const durationCls = "w-full px-2 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm text-center";

/**
 * Find Intervals panel — composition of the search controls, the
 * effort chart and the results table. Search/plan state lives in
 * useIntervalSearch; series math in findIntervals/intervalUtils.
 */
const FindIntervalsPanel = forwardRef(({ activityId, activity, streams }, ref) => {
  const { calendarEvents } = useCalendar();
  const plan = String(activityId).startsWith('garmin_') ? null : availablePlans(activity, calendarEvents)[0];
  const [isOpen, setIsOpen] = useState(false);

  const { timeData, powerData, hrData } = parseStreamSeries(streams);

  const {
    fromPlan, searchType, durationMinutes, setDurationMinutes, durationSeconds, setDurationSeconds,
    intervalCount, setIntervalCount, isSearching, efforts, error, range, setRange,
    hasPower, hasHR, totalDurationMin, searchStartMin, searchEndMin, durationInSeconds,
    selectSearchType, handlePlanToggle, handleSearch, clearEfforts, pendingApi
  } = useIntervalSearch(activityId, plan, timeData, powerData, hrData);

  useImperativeHandle(ref, () => pendingApi);

  const chartData = isOpen ? buildChartData(timeData, powerData, hrData) : [];
  const workEfforts = efforts?.filter(e => e.work !== false) || [];

  if (!activityId || timeData.length === 0) return null;
  if (!hasPower && !hasHR) return null;

  return (
    <div className="pt-3 mt-1 border-t border-gray-200">
      {/* Toggle header */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between py-1.5 hover:opacity-80 transition-opacity"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Search className="h-4 w-4 text-blue-600 flex-shrink-0" />
          <span className="text-xs font-medium text-gray-800">Find Intervals</span>
          <span className="text-[10px] text-gray-400 hidden sm:inline truncate">Search for best efforts in this activity</span>
        </div>
        {isOpen ? (
          <ChevronUp className="h-4 w-4 text-gray-400" />
        ) : (
          <ChevronDown className="h-4 w-4 text-gray-400" />
        )}
      </button>

      {isOpen && (
        <div className="mt-3 space-y-3">
          {/* Search by stream type + Activity range slider */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
            <div className="flex-shrink-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">Search by</label>
              <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden">
                {hasPower && (
                  <button
                    onClick={() => selectSearchType('watts')}
                    className={`py-1.5 px-4 text-xs font-medium transition-colors ${
                      searchType === 'watts'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    Power
                  </button>
                )}
                {hasHR && (
                  <button
                    onClick={() => selectSearchType('heartrate')}
                    className={`py-1.5 px-4 text-xs font-medium transition-colors border-l border-gray-200 ${
                      searchType === 'heartrate'
                        ? 'bg-red-500 text-white border-l-transparent'
                        : 'bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    Heart Rate
                  </button>
                )}
              </div>
            </div>
            <div className="flex-1 min-w-[120px] w-full sm:w-auto sm:ml-6" title="Drag the handles to skip warmup/cooldown">
              <label className="text-xs font-medium text-gray-600 mb-1 block">Search range (min)</label>
              <RangeSlider
                min={0}
                max={Math.round(totalDurationMin)}
                valueMin={searchStartMin}
                valueMax={searchEndMin}
                onChange={setRange}
                step={1}
                hideInputs
                compact
              />
            </div>
          </div>

          {/* Number of intervals + Duration + Search */}
          <div className="flex flex-wrap sm:flex-nowrap items-start gap-2 sm:gap-3">
            <div className="flex-shrink-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">Intervals</label>
              <NumberInput
                value={intervalCount}
                onChange={(e) => setIntervalCount(Math.max(1, Math.min(20, parseInt(e.target.value) || 1)))}
                min={1}
                max={20}
                className={intervalCls}
                style={{ fontSize: '16px' }}
                sublabel="Intervals"
                wrapperClassName="w-20"
              />
            </div>
            <div className="flex-shrink-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">Duration (mm:ss)</label>
              <div className="flex items-center gap-1">
                <NumberInput
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Math.max(0, Math.min(999, parseInt(e.target.value) || 0)))}
                  min={0}
                  max={999}
                  className={durationCls}
                  style={{ fontSize: '16px' }}
                  sublabel="Minutes"
                  wrapperClassName="w-20"
                />
                <span className="text-gray-500 font-bold text-sm mb-3">:</span>
                <NumberInput
                  value={String(durationSeconds).padStart(2, '0')}
                  onChange={(e) => setDurationSeconds(Math.max(0, Math.min(59, parseInt(e.target.value) || 0)))}
                  min={0}
                  max={59}
                  className={durationCls}
                  style={{ fontSize: '16px' }}
                  sublabel="Seconds"
                  wrapperClassName="w-20"
                />
              </div>
            </div>
            <button
              onClick={handleSearch}
              disabled={isSearching || durationInSeconds <= 0}
              className="px-4 py-2 sm:mt-5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center gap-1.5 text-sm font-medium whitespace-nowrap flex-shrink-0"
            >
              {isSearching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Search
            </button>
            {plan && (
              <label
                className={`flex items-center gap-2 sm:mt-5 select-none flex-shrink-0 ${isSearching ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                title={`Use the interval structure from the planned workout "${plan.name || 'Planned workout'}". Every work and recovery step keeps its exact workout duration; the recorded power and heart rate are only used to calculate the interval values.`}
              >
                <input
                  type="checkbox"
                  checked={fromPlan}
                  disabled={isSearching}
                  onChange={(e) => handlePlanToggle(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="relative w-9 h-5 bg-gray-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-emerald-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                <span className={`text-xs font-medium leading-tight ${fromPlan ? 'text-emerald-700' : 'text-gray-700'}`}>
                  Use Intervals from Workout
                </span>
              </label>
            )}
          </div>

          {/* Error */}
          {error && (
            <div className="text-xs text-red-600 bg-red-50 rounded-lg p-2.5 border border-red-100">{error}</div>
          )}

          {/* Activity Overview */}
          {chartData.length > 0 && (
            <div className="bg-gray-50 rounded-lg p-3 space-y-3">
              <div className="flex items-center justify-between">
                {efforts && efforts.length > 0 ? (
                  <h4 className="text-xs font-medium text-gray-700">
                    {fromPlan ? (
                      <>{workEfforts.length} planned interval{workEfforts.length > 1 ? 's' : ''}{' '}
                        <span className="text-gray-400 font-normal">({plan?.name || 'planned workout'})</span></>
                    ) : (
                      <>Found {efforts.length} best {searchType === 'watts' ? 'power' : 'HR'} interval{efforts.length > 1 ? 's' : ''}{' '}
                        <span className="text-gray-400 font-normal">
                          ({formatDurationLabel(durationInSeconds)} each)
                        </span></>
                    )}
                  </h4>
                ) : (
                  <h4 className="text-xs font-medium text-gray-700">Activity Overview</h4>
                )}
                {efforts && efforts.length > 0 && (
                  <button
                    onClick={clearEfforts}
                    className="p-1 hover:bg-gray-200 rounded transition-colors"
                    title="Clear results"
                  >
                    <X className="h-3.5 w-3.5 text-gray-400" />
                  </button>
                )}
              </div>

              <EffortChart
                chartData={chartData}
                hasPower={hasPower}
                hasHR={hasHR}
                searchType={searchType}
                totalDurationMin={totalDurationMin}
                searchStartMin={searchStartMin}
                searchEndMin={searchEndMin}
                workEfforts={workEfforts}
                timeData={timeData}
                fromPlan={fromPlan}
              />

              {efforts && efforts.length > 0 && (
                <EffortTable
                  efforts={efforts}
                  timeData={timeData}
                  values={searchType === 'watts' ? powerData : hrData}
                  searchType={searchType}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

FindIntervalsPanel.displayName = 'FindIntervalsPanel';

export default FindIntervalsPanel;
