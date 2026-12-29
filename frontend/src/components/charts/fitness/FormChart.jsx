import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Area, ComposedChart, ReferenceArea } from 'recharts';
import { TrendingUp } from 'lucide-react';

const TOOLTIP_STYLE = { backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' };

// Background bands mirror the TSB zones — the labels on the right
// must stay aligned with these y-ranges.
const ZONE_BANDS = [
  { y1: 25, y2: 50, fill: '#10b981', opacity: 0.15 },
  { y1: 5, y2: 25, fill: '#22c55e', opacity: 0.15 },
  { y1: -10, y2: 5, fill: '#9ca3af', opacity: 0.1 },
  { y1: -30, y2: -10, fill: '#f59e0b', opacity: 0.2 },
  { y1: -50, y2: -30, fill: '#ef4444', opacity: 0.15 },
];

/** Form (TSB) over time with the zone bands behind it. */
const FormChart = ({ fitnessData }) => (
  <div className="card-mobile">
    <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
      <TrendingUp className="h-5 w-5 text-green-600" />
      Form - TSB
    </h2>
    <div className="h-48 relative">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={fitnessData} margin={{ top: 10, right: 80, left: -35, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />

          {ZONE_BANDS.map(b => (
            <ReferenceArea key={b.y1} y1={b.y1} y2={b.y2} fill={b.fill} fillOpacity={b.opacity} />
          ))}

          <XAxis
            dataKey="dateFormatted"
            tick={{ fontSize: 10 }}
            interval="preserveStartEnd"
            axisLine={{ stroke: '#d1d5db' }}
            tickLine={{ stroke: '#d1d5db' }}
          />
          <YAxis
            tick={{ fontSize: 10 }}
            domain={[-50, 50]}
            ticks={[-50, -30, -10, 5, 25, 50]}
            axisLine={{ stroke: '#d1d5db' }}
            tickLine={{ stroke: '#d1d5db' }}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(value, name) => [Math.round(value), name]}
            labelStyle={{ fontWeight: 'bold', marginBottom: '4px' }}
          />
          <Area
            type="monotone"
            dataKey="form"
            name="(TSB)"
            fill="#22c55e"
            fillOpacity={0.3}
            stroke="#22c55e"
            strokeWidth={2}
          />
          <ReferenceLine y={0} stroke="#6b7280" strokeWidth={1} strokeDasharray="3 3" />
        </ComposedChart>
      </ResponsiveContainer>

      {/* Zone labels on right side - positioned absolutely like intervals.icu */}
      <div className="absolute right-0 top-[10px] bottom-[25px] flex flex-col justify-between text-[10px] font-medium pr-1" style={{ width: '45px' }}>
        <span className="text-emerald-500 text-right">Fresh</span>
        <span className="text-green-500 text-right">Transition</span>
        <span className="text-gray-400 text-right">Grey Zone</span>
        <span className="text-amber-500 text-right">Optimal</span>
        <span className="text-red-500 text-right">High Risk</span>
      </div>
    </div>

    <div className="mt-2 text-xs text-gray-600">
      <p>
        Your form is your fitness less your fatigue. When your form is in <span className="text-emerald-600 font-medium">fresh</span> and you are fit then you are ready to race.
        Avoid staying in the <span className="text-red-600 font-medium">high risk zone</span> for too long or you might become over trained.
        You need to include periodic rest weeks in your training to recover from fatigue and to be at your best for goal events.
      </p>
    </div>
  </div>
);

export default FormChart;
