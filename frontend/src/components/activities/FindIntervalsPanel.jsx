import { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import { Search, Loader2, ChevronDown, ChevronUp, X } from 'lucide-react';
import NumberInput from '../shared/NumberInput';
import RangeSlider from '../ui/RangeSlider';
import { ComposedChart, Area, Line, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid, ReferenceArea } from 'recharts';
import api from '../../api/axios';
import { useCalendar } from '../../context/CalendarContext';
import { availablePlans, intervalsPayload, plannedIntervals } from '../../utils/plannedIntervals';

const intervalCls = "w-20 px-2 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm text-center";
const durationCls = "w-full px-2 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm text-center";

const FindIntervalsPanel = forwardRef(({ activityId, activity, streams }, ref) => {
  const { calendarEvents } = useCalendar();
  const plan = String(activityId).startsWith('garmin_') ? null : availablePlans(activity, calendarEvents)[0];
  const [fromPlan, setFromPlan] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [searchType, setSearchType] = useState('watts');
  const [durationMinutes, setDurationMinutes] = useState(5);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [intervalCount, setIntervalCount] = useState(3);
  const [isSearching, setIsSearching] = useState(false);
  const [efforts, setEfforts] = useState(null);
  const [error, setError] = useState(null);
  const [range, setRange] = useState({ min: 0, max: 0 });

  // Parse streams data - handle both array and object formats
  let timeData = [];
  let powerData = [];
  let hrData = [];

  if (Array.isArray(streams)) {
    // Array format: [{type: 'time', data: [...]}, ...]
    const timeStream = streams.find(s => s.type === 'time');
    const wattsStream = streams.find(s => s.type === 'watts');
    const hrStream = streams.find(s => s.type === 'heartrate');
    timeData = timeStream?.data || [];
    powerData = wattsStream?.data || [];
    hrData = hrStream?.data || [];
  } else if (streams) {
    // Object format: handle both {time: {data: [...]}} and {time: [...]}
    timeData = Array.isArray(streams.time) ? streams.time : (streams.time?.data || []);
    powerData = Array.isArray(streams.watts) ? streams.watts : (streams.watts?.data || []);
    hrData = Array.isArray(streams.heartrate) ? streams.heartrate : (streams.heartrate?.data || []);
  }

  const hasPower = powerData.length > 0 && powerData.some(v => v > 0);
  const hasHR = hrData.length > 0 && hrData.some(v => v > 0);

  // Default searchType to available stream
  useEffect(() => {
    if (!hasPower && hasHR) setSearchType('heartrate');
    else if (hasPower) setSearchType('watts');
  }, [hasPower, hasHR]);

  const applyPlan = () => {
    setError(null);
    setEfforts(null);
    try {
      const values = searchType === 'watts' ? powerData : hrData;
      const alignmentValues = hasPower ? powerData : hrData;
      setEfforts(plannedIntervals(plan.workout_doc.steps, timeData, alignmentValues).map(r => {
        const slice = values.slice(r.start_index, r.end_index).filter(v => v > 0);
        return {
          ...r,
          average: slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : 0,
          duration: Math.round((timeData[r.end_index] ?? timeData.at(-1) + 1) - timeData[r.start_index])
        };
      }));
      setFromPlan(true);
    } catch (err) {
      setFromPlan(false);
      setError(err.message);
    }
  };

  const handlePlanToggle = (enabled) => {
    if (enabled) {
      applyPlan();
    } else {
      setFromPlan(false);
      setEfforts(null);
      setError(null);
    }
  };

  useImperativeHandle(ref, () => ({
    hasPendingEfforts: () => !!(efforts && efforts.length > 0),
    getPendingPayload: () => {
      if (!efforts || efforts.length === 0) return null;
      if (fromPlan) return intervalsPayload(efforts);
      return efforts.map((effort, idx) => ({
        start_index: effort.start_index,
        end_index: effort.end_index,
        type: 'WORK',
        label: `${searchType === 'watts' ? 'Power' : 'HR'} #${idx + 1}`
      }));
    },
    getSearchDuration: () => fromPlan ? null : (durationMinutes || 0) * 60 + (durationSeconds || 0),
    clearEfforts: () => {
      setEfforts(null);
      setFromPlan(false);
    }
  }));

  // Filter out overlapping efforts - keep only non-overlapping intervals
  const filterNonOverlapping = (allEfforts, desiredCount) => {
    if (!allEfforts || allEfforts.length === 0) return [];
    // Efforts are sorted by average (descending) from the API
    const selected = [allEfforts[0]];
    for (let i = 1; i < allEfforts.length && selected.length < desiredCount; i++) {
      const effort = allEfforts[i];
      const overlaps = selected.some(s =>
        effort.start_index < s.end_index && effort.end_index > s.start_index
      );
      if (!overlaps) {
        selected.push(effort);
      }
    }
    return selected;
  };

  const handleSearch = async () => {
    setFromPlan(false);
    setIsSearching(true);
    setError(null);
    setEfforts(null);

    const durationInSeconds = (durationMinutes || 0) * 60 + (durationSeconds || 0);
    if (durationInSeconds <= 0) return;

    try {
      // Use compute-intervals endpoint that calculates intervals locally from streams
      // Returns intervals in chronological order (by start time)
      const params = {
        stream: searchType,
        duration: durationInSeconds,
        count: intervalCount
      };
      const skipSeconds = Math.round(searchStartMin * 60);
      const cooldownSeconds = Math.round((totalDurationMin - searchEndMin) * 60);
      if (skipSeconds > 0) {
        params.skipSeconds = skipSeconds;
      }
      if (cooldownSeconds > 0) {
        params.cooldownSeconds = cooldownSeconds;
      }
      const response = await api.get(`/statistics/activity/${activityId}/compute-intervals`, { params });
      const data = response.data;
      if (data.efforts && Array.isArray(data.efforts) && data.efforts.length > 0) {
        // Efforts are already sorted chronologically by the backend
        setEfforts(data.efforts);
      } else {
        setError('No intervals found for these criteria.');
      }
    } catch (err) {
      console.error('Find intervals error:', err);
      setError(err.response?.data?.error || 'Failed to search for intervals.');
    } finally {
      setIsSearching(false);
    }
  };

  const formatDurationLabel = (seconds) => {
    if (seconds >= 60) {
      const m = Math.floor(seconds / 60);
      const s = seconds % 60;
      return s > 0 ? `${m}m ${s}s` : `${m}m`;
    }
    return `${seconds}s`;
  };

  // Build chart data with highlighted efforts
  const buildChartData = () => {
    if (timeData.length === 0) return [];

    const sampleRate = 30; // one point per 30 s, matching the standard Activity Overview
    const chartData = [];
    for (let i = 0; i < timeData.length; i += sampleRate) {
      chartData.push({
        time: Math.round(timeData[i] / 60 * 10) / 10,
        watts: powerData[i] || null,
        hr: hrData[i] || null
      });
    }
    return chartData;
  };

  const chartData = isOpen ? buildChartData() : [];

  // Calculate total activity duration in minutes for minimum visual width
  const totalDurationMin = timeData.length > 0 ? (timeData[timeData.length - 1] || 0) / 60 : 1;
  const searchStartMin = range.min || 0;
  const searchEndMin = range.max > 0 ? range.max : Math.round(totalDurationMin);
  const minVisualWidthMin = totalDurationMin * 0.015; // At least 1.5% of chart width

  const getEffortTimeRange = (effort, idx, allEfforts) => {
    const startTime = timeData[effort.start_index] || 0;
    const endTime = timeData[effort.end_index] ?? (timeData.at(-1) || 0) + 1;
    let startMin = Math.round(startTime / 60 * 10) / 10;
    let endMin = Math.round(endTime / 60 * 10) / 10;

    // Ensure a minimum visual width so short intervals are visible
    if (endMin - startMin < minVisualWidthMin) {
      endMin = startMin + minVisualWidthMin;
    }

    // For short intervals (<60s) and HR searches, ensure visual separation
    const isShortInterval = (endTime - startTime) < 60;
    const isHRSearch = searchType === 'heartrate';

    if (isShortInterval && isHRSearch && idx > 0) {
      // Simple separation: add index-based offset for HR short intervals
      const offset = idx * minVisualWidthMin * 0.5;
      startMin = startMin + offset;
      endMin = endMin + offset;
    }

    return { startMin, endMin };
  };

  // Table rows: work intervals in time order with RECOVERY rows for planned
  // recovery steps and all uncovered time — the split saved to Intervals.icu.
  const tableRows = () => {
    if (!efforts?.length) return [];
    const values = searchType === 'watts' ? powerData : hrData;
    const timeAt = i => timeData[i] ?? (timeData.at(-1) || 0) + 1;
    const avg = (from, to) => {
      const v = values.slice(from, to).filter(x => x > 0);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    };
    let n = 0;
    const sorted = efforts.map(effort => ({ ...effort, recovery: effort.work === false, idx: effort.work === false ? null : n++ }))
      .sort((a, b) => a.start_index - b.start_index);
    const rows = [];
    const gap = (from, to) => {
      if (to > from) rows.push({
        recovery: true,
        start_index: from,
        average: avg(from, to),
        duration: Math.round(timeAt(to) - timeAt(from))
      });
    };
    // Warm-up before the first and cool-down after the last interval are
    // uncovered time too — Intervals stores them as RECOVERY as well.
    sorted.forEach((work, i) => {
      gap(i ? sorted[i - 1].end_index : 0, work.start_index);
      rows.push(work);
    });
    gap(sorted.at(-1).end_index, timeData.length);
    return rows;
  };

  const workEfforts = efforts?.filter(e => e.work !== false) || [];

  const EFFORT_COLORS = [
    'rgba(34, 197, 94, 0.30)',
    'rgba(249, 115, 22, 0.30)',
    'rgba(168, 85, 247, 0.30)',
    'rgba(236, 72, 153, 0.30)',
    'rgba(20, 184, 166, 0.30)',
    'rgba(245, 158, 11, 0.30)',
    'rgba(99, 102, 241, 0.30)',
    'rgba(6, 182, 212, 0.30)',
  ];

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
                    onClick={() => { setSearchType('watts'); setEfforts(null); setFromPlan(false); setError(null); }}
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
                    onClick={() => { setSearchType('heartrate'); setEfforts(null); setFromPlan(false); setError(null); }}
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
              <label className="text-xs font-medium text-gray-600 mb-1 block">Activity range</label>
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
              disabled={isSearching || ((durationMinutes || 0) * 60 + (durationSeconds || 0) <= 0)}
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
          {isOpen && chartData.length > 0 && (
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
                          ({formatDurationLabel((durationMinutes || 0) * 60 + (durationSeconds || 0))} each)
                        </span></>
                    )}
                  </h4>
                ) : (
                  <h4 className="text-xs font-medium text-gray-700">Activity Overview</h4>
                )}
                {efforts && efforts.length > 0 && (
                  <button
                    onClick={() => { setEfforts(null); setFromPlan(false); }}
                    className="p-1 hover:bg-gray-200 rounded transition-colors"
                    title="Clear results"
                  >
                    <X className="h-3.5 w-3.5 text-gray-400" />
                  </button>
                )}
              </div>

              {/* Chart */}
              <div className="bg-white rounded-lg p-2">
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis
                        dataKey="time"
                        type="number"
                        domain={[0, Math.round(totalDurationMin)]}
                        tick={{ fontSize: 10 }}
                        tickFormatter={(v) => `${Math.round(v)}m`}
                      />
                      {hasPower && (
                        <YAxis
                          yAxisId="watts"
                          orientation="left"
                          tick={{ fontSize: 10 }}
                          domain={[0, 'auto']}
                        />
                      )}
                      {hasHR && (
                        <YAxis
                          yAxisId="hr"
                          orientation={hasPower ? 'right' : 'left'}
                          tick={{ fontSize: 10 }}
                          domain={[0, 'dataMax + 20']}
                        />
                      )}
                      <Tooltip
                        formatter={(value, name) => [
                          Math.round(value),
                          name === 'watts' ? 'Power (W)' : 'HR (bpm)'
                        ]}
                        labelFormatter={(v) => `${v} min`}
                      />
                      {hasPower && (
                        <Area
                          yAxisId="watts"
                          type="monotone"
                          dataKey="watts"
                          fill="#3b82f6"
                          fillOpacity={0.3}
                          stroke="#3b82f6"
                          strokeWidth={1}
                          connectNulls
                          name="watts"
                        />
                      )}
                      {hasHR && (
                        <Line
                          yAxisId="hr"
                          type="monotone"
                          dataKey="hr"
                          stroke="#ef4444"
                          strokeWidth={2}
                          dot={false}
                          connectNulls
                          name="hr"
                        />
                      )}
                      {searchStartMin > 0 && (
                        <ReferenceArea
                          yAxisId={searchType === 'watts' ? 'watts' : 'hr'}
                          x1={0}
                          x2={searchStartMin}
                          fill="rgba(71, 85, 105, 0.35)"
                        />
                      )}
                      {searchEndMin < Math.round(totalDurationMin) && (
                        <ReferenceArea
                          yAxisId={searchType === 'watts' ? 'watts' : 'hr'}
                          x1={searchEndMin}
                          x2={Math.round(totalDurationMin)}
                          fill="rgba(71, 85, 105, 0.35)"
                        />
                      )}
                      {workEfforts.map((effort, idx) => {
                        const { startMin, endMin } = getEffortTimeRange(effort, idx, workEfforts);
                        return (
                          <ReferenceArea
                            key={idx}
                            yAxisId={searchType === 'watts' ? 'watts' : 'hr'}
                            x1={startMin}
                            x2={endMin}
                            fill={EFFORT_COLORS[idx % EFFORT_COLORS.length]}
                            stroke={EFFORT_COLORS[idx % EFFORT_COLORS.length].replace('0.30', '0.9')}
                            strokeWidth={2}
                          />
                        );
                      })}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-wrap justify-center gap-3 mt-1.5 text-[10px] text-gray-500">
                  {hasPower && (
                    <div className="flex items-center gap-1">
                      <div className="w-2.5 h-2.5 bg-blue-500 rounded-lg" />
                      <span>Power</span>
                    </div>
                  )}
                  {hasHR && (
                    <div className="flex items-center gap-1">
                      <div className="w-2.5 h-0.5 bg-red-500 rounded" />
                      <span>Heart Rate</span>
                    </div>
                  )}
                  <div className="flex items-center gap-1">
                    <div className="w-2.5 h-2.5 bg-green-400/40 rounded-lg border border-green-500/50" />
                    <span>{fromPlan ? 'Planned intervals' : 'Best intervals'}</span>
                  </div>
                </div>
              </div>

              {efforts && efforts.length > 0 && ( <>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="text-left py-1.5 px-2 font-medium text-gray-500">#</th>
                    <th className="text-right py-1.5 px-2 font-medium text-gray-500">
                      Avg {searchType === 'watts' ? 'W' : 'bpm'}
                    </th>
                    <th className="text-right py-1.5 px-2 font-medium text-gray-500">Duration</th>
                    <th className="text-right py-1.5 px-2 font-medium text-gray-500">Start</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows().map((effort) => {
                    const startTimeSec = timeData[effort.start_index] || 0;
                    const { idx, recovery } = effort;
                    return (
                      <tr key={`${recovery ? 'r' : 'w'}${effort.start_index}`}
                        className={`border-b border-gray-100 last:border-b-0 ${recovery ? 'bg-gray-50/70 text-gray-400' : ''}`}>
                        <td className="py-1.5 px-2">
                          {recovery ? (
                            <span className="text-[10px] font-medium uppercase tracking-wide text-gray-400">Recovery</span>
                          ) : (
                            <span
                              className="inline-flex items-center justify-center w-5 h-5 rounded text-white text-[10px] font-bold"
                              style={{ backgroundColor: EFFORT_COLORS[idx % EFFORT_COLORS.length].replace('0.30', '0.85') }}
                            >
                              {idx + 1}
                            </span>
                          )}
                        </td>
                        <td className={`py-1.5 px-2 text-right ${recovery ? 'text-gray-500' : 'font-semibold text-gray-900'}`}>
                          {Math.round(effort.average)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-gray-500">
                          {formatDurationLabel(effort.duration)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-gray-500">
                          {formatDurationLabel(Math.round(startTimeSec))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <p className="text-[10px] text-blue-600 italic">These intervals will be applied when you click Save</p>
              </>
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
