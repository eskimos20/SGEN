import { Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area, ComposedChart } from 'recharts';
import { Activity } from 'lucide-react';

const CHART_MARGIN = { top: 5, right: 5, left: -35, bottom: 5 };
const TOOLTIP_STYLE = { backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' };

/** CTL/ATL over time — fitness as a filled blue line, fatigue cyan,
 *  intervals.icu style. */
const CtlAtlChart = ({ fitnessData }) => (
  <div className="card-mobile">
    <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
      <Activity className="h-5 w-5 text-blue-600" />
      CTL - ATL
    </h2>
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={fitnessData} margin={CHART_MARGIN}>
          <defs>
            <linearGradient id="fitnessGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
          <XAxis
            dataKey="dateFormatted"
            tick={{ fontSize: 10 }}
            interval="preserveStartEnd"
            axisLine={{ stroke: '#d1d5db' }}
            tickLine={{ stroke: '#d1d5db' }}
          />
          <YAxis
            yAxisId="fitness"
            tick={{ fontSize: 10 }}
            domain={[0, 'auto']}
            axisLine={{ stroke: '#d1d5db' }}
            tickLine={{ stroke: '#d1d5db' }}
          />
          <YAxis
            yAxisId="fitness"
            orientation="right"
            tick={{ fontSize: 10 }}
            domain={[0, 'auto']}
            axisLine={{ stroke: '#d1d5db' }}
            tickLine={{ stroke: '#d1d5db' }}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(value, name) => [Math.round(value), name]}
            labelStyle={{ fontWeight: 'bold', marginBottom: '4px' }}
          />
          <Area
            yAxisId="fitness"
            type="monotone"
            dataKey="ctl"
            stroke="none"
            fill="url(#fitnessGradient)"
            isAnimationActive={false}
            legendType="none"
            activeDot={false}
            tooltipType="none"
          />
          <Line
            yAxisId="fitness"
            type="monotone"
            dataKey="ctl"
            name="(CTL)"
            stroke="#3b82f6"
            strokeWidth={2.5}
            dot={false}
          />
          <Line
            yAxisId="fitness"
            type="monotone"
            dataKey="atl"
            name="(ATL)"
            stroke="#06b6d4"
            strokeWidth={2.5}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>

    <div className="mt-3 text-xs text-gray-600">
      <p>
        <span className="inline-block w-3 h-3 rounded mr-2" style={{ backgroundColor: '#3b82f6' }}></span>
        <strong>The blue line shows fitness.</strong> This is an exponentially weighted moving average of your training load.
        <span className="inline-block w-3 h-3 rounded mx-2" style={{ backgroundColor: '#06b6d4' }}></span>
        <strong>The cyan line shows fatigue.</strong> To get fitter you need to create stress by increasing training load i.e. keeping the fatigue line above the fitness line.
      </p>
    </div>
  </div>
);

export default CtlAtlChart;
