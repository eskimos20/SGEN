import { useMemo } from 'react';
import { Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area, ComposedChart } from 'recharts';
import { Moon } from 'lucide-react';
import { SLEEP_SCORE_CATEGORIES, getSleepScoreIndex } from '../../../utils/healthMetrics';
import { averageOf } from './fitnessData';

const formatHours = (value) => {
  if (value === undefined || value === null || isNaN(value)) return '0h';
  const h = Math.floor(value);
  const m = Math.round((value - h) * 60);
  return m > 0 ? `${h}h${m}m` : `${h}h`;
};

const tooltipValue = (value, name) => {
  if (name === 'Sleep') {
    const h = Math.floor(value);
    const m = Math.round((value - h) * 60);
    return [m > 0 ? `${h}h ${m}min` : `${h}h`, name];
  }
  return [value, name];
};

/** Sleep duration plus sleep score over time, with the score's
 *  quality bands spelled out below the chart. */
const SleepChart = ({ fitnessData }) => {
  const avgSleepScore = useMemo(() => averageOf(fitnessData, 'sleepScore'), [fitnessData]);
  const sleepScoreActiveIndex = getSleepScoreIndex(avgSleepScore);
  const hasSleepScore = fitnessData.some(d => d.sleepScore !== null);

  return (
    <div className="card-mobile">
      <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
        <Moon className="h-5 w-5 text-indigo-600" />
        Sleep Data
      </h2>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={fitnessData} margin={{ top: 5, right: 5, left: -35, bottom: 5 }}>
            <defs>
              <linearGradient id="sleepGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#6366f1" stopOpacity={0.25} />
                <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              dataKey="dateFormatted"
              tick={{ fontSize: 11 }}
              interval="preserveStartEnd"
            />
            <YAxis
              yAxisId="left"
              tick={{ fontSize: 11 }}
              domain={[0, 'auto']}
              tickFormatter={formatHours}
            />
            {hasSleepScore && (
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fontSize: 11 }}
                domain={[0, 100]}
                label={{ value: 'Sleep Score', angle: 90, position: 'insideRight', fontSize: 10, fill: '#a855f7' }}
              />
            )}
            <Tooltip
              contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              formatter={tooltipValue}
            />
            <Area
              yAxisId="left"
              type="linear"
              dataKey="sleepHours"
              stroke="none"
              fill="url(#sleepGradient)"
              isAnimationActive={false}
              legendType="none"
              activeDot={false}
              tooltipType="none"
              connectNulls
            />
            <Line
              yAxisId="left"
              type="linear"
              dataKey="sleepHours"
              name="Sleep"
              stroke="#6366f1"
              strokeWidth={2.5}
              dot={false}
              connectNulls
            />
            {hasSleepScore && (
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="sleepScore"
                name="Sleep Score"
                stroke="#a855f7"
                strokeWidth={2}
                dot={false}
                connectNulls
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {/* Custom legend below chart */}
      <div className="flex justify-center gap-4 mt-2 text-xs">
        <div className="flex items-center gap-1">
          <div className="w-4 h-0.5 bg-indigo-500" />
          <span>Sleep (hours)</span>
        </div>
        {hasSleepScore && (
          <div className="flex items-center gap-1">
            <div className="w-3 h-1 bg-purple-500 rounded" />
            <span>Sleep Score</span>
          </div>
        )}
      </div>
      {/* Sleep Score interpretation guide */}
      {hasSleepScore && (
        <div className="mt-3 text-xs text-gray-600 space-y-2">
          <p>
            <strong>Sleep Score</strong> (0–100) rates the quality and restfulness of your sleep
            {avgSleepScore !== null && (
              <> — your average is <strong>{avgSleepScore}</strong>{sleepScoreActiveIndex >= 0 && <> (<strong className={SLEEP_SCORE_CATEGORIES[sleepScoreActiveIndex].text}>{SLEEP_SCORE_CATEGORIES[sleepScoreActiveIndex].name}</strong>)</>}</>
            )}:
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {SLEEP_SCORE_CATEGORIES.map((cat, i) => (
              <span
                key={i}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded ${i === sleepScoreActiveIndex ? 'ring-2 ring-offset-1 ring-current bg-gray-50' : ''}`}
              >
                <span className={`inline-block w-2.5 h-2.5 rounded-full ${cat.dot}`} />
                <strong className={cat.text}>{cat.name}:</strong> {cat.label}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default SleepChart;
