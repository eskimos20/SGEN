import { useMemo } from 'react';
import { Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Area, ComposedChart } from 'recharts';
import { Heart } from 'lucide-react';
import { calculateAge } from '../../../utils/athleteUtils';
import { HRV_AGE_RANGES, HRV_CATEGORIES, getHrvBracket, getHrvRangeLabels, getHrvCategoryIndex } from '../../../utils/healthMetrics';
import { averageOf } from './fitnessData';

// Used when the athlete's date of birth is not set — the reference
// ranges are population guidance, and 40–50 is the middle bracket.
const DEFAULT_BRACKET = HRV_AGE_RANGES.find(r => r.label === '40–50');

/** HRV (rMSSD/SDNN) and resting HR over time, with the age-adjusted
 *  reference ranges spelled out below the chart. */
const HrvChart = ({ fitnessData, athleteProfile }) => {
  const age = useMemo(() => {
    const dob = athleteProfile?.athlete?.icu_date_of_birth;
    return dob ? calculateAge(dob) : null;
  }, [athleteProfile]);

  const avgHrv = useMemo(() => averageOf(fitnessData, 'hrv'), [fitnessData]);

  const ageKnown = age != null && !isNaN(age);
  const hrvBracket = ageKnown ? getHrvBracket(age) : DEFAULT_BRACKET;
  const hrvActiveIndex = hrvBracket ? getHrvCategoryIndex(avgHrv, hrvBracket.t) : -1;

  const hasHrv = fitnessData.some(d => d.hrv !== null);
  const hasHrvSdnn = fitnessData.some(d => d.hrvSDNN !== null);
  const hasRestingHr = fitnessData.some(d => d.restingHR !== null);

  return (
    <div className="card-mobile">
      <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
        <Heart className="h-5 w-5 text-pink-600" />
        Heart Rate Variability (HRV)
      </h2>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={fitnessData} margin={{ top: 5, right: 5, left: -35, bottom: 5 }}>
            <defs>
              <linearGradient id="hrvGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ec4899" stopOpacity={0.25} />
                <stop offset="100%" stopColor="#ec4899" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              dataKey="dateFormatted"
              tick={{ fontSize: 11 }}
              interval="preserveStartEnd"
            />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip
              contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
            />
            <Legend />
            {hasHrv && (
              <Area
                type="monotone"
                dataKey="hrv"
                stroke="none"
                fill="url(#hrvGradient)"
                isAnimationActive={false}
                legendType="none"
                activeDot={false}
                tooltipType="none"
                connectNulls
              />
            )}
            {hasHrv && (
              <Line
                type="monotone"
                dataKey="hrv"
                name="HRV (rMSSD)"
                stroke="#ec4899"
                strokeWidth={2}
                dot={false}
                connectNulls
              />
            )}
            {hasHrvSdnn && (
              <Line
                type="monotone"
                dataKey="hrvSDNN"
                name="HRV (SDNN)"
                stroke="#f472b6"
                strokeWidth={2}
                dot={false}
                connectNulls
              />
            )}
            {hasRestingHr && (
              <Line
                type="monotone"
                dataKey="restingHR"
                name="Resting HR"
                stroke="#f87171"
                strokeWidth={2}
                dot={false}
                connectNulls
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {/* HRV interpretation guide - age-based reference ranges */}
      <div className="mt-3 text-xs text-gray-600 space-y-2">
        <p className="flex flex-wrap items-center gap-x-1 gap-y-1">
          <span>
            <strong>HRV (rMSSD)</strong> reflects recovery and stress (higher is generally better). Reference ranges for age {hrvBracket.label}
          </span>
          {ageKnown ? (
            <span className="inline-flex items-center rounded-full bg-pink-100 text-pink-700 px-2 py-0.5 font-medium">
              Your age group
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-700 px-2 py-0.5 font-medium" title="Add your date of birth in your profile for age-adjusted ranges">
              Age not set — using default
            </span>
          )}
          {avgHrv !== null && (
            <span>— your average is <strong>{avgHrv} ms</strong>{hrvActiveIndex >= 0 && <> (<strong className={HRV_CATEGORIES[hrvActiveIndex].text}>{HRV_CATEGORIES[hrvActiveIndex].name}</strong>)</>}</span>
          )}
        </p>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {getHrvRangeLabels(hrvBracket.t).map((label, i) => (
            <span
              key={i}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded ${i === hrvActiveIndex ? 'ring-2 ring-offset-1 ring-current bg-gray-50' : ''}`}
            >
              <span className={`inline-block w-2.5 h-2.5 rounded-full ${HRV_CATEGORIES[i].dot}`} />
              <strong className={HRV_CATEGORIES[i].text}>{HRV_CATEGORIES[i].name}:</strong> {label}
            </span>
          ))}
        </div>
        <p className="text-gray-400">Approximate population-based guidance, not medical thresholds.</p>
        <p>
          <strong>Resting HR:</strong> lower is generally better. A rising resting heart rate often signals fatigue, stress, or oncoming illness.
        </p>
      </div>
    </div>
  );
};

export default HrvChart;
