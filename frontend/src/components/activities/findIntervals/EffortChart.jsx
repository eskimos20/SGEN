import { ComposedChart, Area, Line, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid, ReferenceArea } from 'recharts';
import { EFFORT_COLORS, getEffortTimeRange } from './intervalUtils';

/**
 * Power/HR overview chart with the search window and found effort
 * ranges highlighted. Presentational.
 */
const EffortChart = ({ chartData, hasPower, hasHR, searchType, totalDurationMin,
                       searchStartMin, searchEndMin, workEfforts, timeData, fromPlan }) => (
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
            const { startMin, endMin } = getEffortTimeRange(effort, idx, timeData, totalDurationMin, searchType);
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
);

export default EffortChart;
