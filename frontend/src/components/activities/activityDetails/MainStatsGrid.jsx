import { Activity, Heart, Zap, Clock, TrendingUp, Gauge, Flame, Target, Footprints, Mountain, RotateCcw, Route, Utensils, Scale } from 'lucide-react';
import StatCard, { Tooltip } from './StatCard';
import { getActivityKcal } from '../../../utils/nutrition/energy';

const TOOLTIPS = {
  duration: 'Moving time is the time spent moving, i.e. excluding time when you were stopped. Elapsed time is the total duration of the activity.',
  distance: 'Total distance covered during the activity.',
  avgPower: 'Average power output for the activity including time when you were not pedalling.',
  np: 'Normalized Power (NP) is an estimate of the power that you could have maintained for the same physiological cost if your power output had been perfectly constant. It is a better measure of the true physiological demands of a training session than average power.',
  maxPower: 'Maximum power output recorded during the activity.',
  avgHr: 'Average heart rate (bpm) for the activity.',
  maxHr: 'Maximum heart rate (bpm) recorded during the activity.',
  tss: 'Training Stress Score (TSS) takes into account both the intensity (IF) and the duration of the training session. A one hour ride at threshold power has a TSS of 100. TSS < 150 is low (recovery generally complete by next day), 150–300 medium, 300–450 high, > 450 very high (residual fatigue lasting several days likely).',
  intensity: 'Intensity Factor (IF) is the ratio of Normalized Power to your threshold power (FTP). IF < 0.75 = recovery, 0.75–0.85 = endurance, 0.85–0.95 = tempo, 0.95–1.05 = threshold, 1.05–1.15 = short TT or track, > 1.15 = prologue or pursuit.',
  vi: 'Variability Index (VI) is Normalized Power divided by Average Power. It shows how steadily the activity was paced. A VI of 1.0 means perfectly constant effort. Time trials and triathlons should be 1.05 or less. Criteriums and mountain bike races may be 1.3 or higher.',
  ef: 'Efficiency Factor (EF) is Normalized Power divided by average heart rate. It measures aerobic efficiency — the higher the value, the more power you produce per heartbeat. Track this over time on similar steady-state workouts to monitor aerobic fitness gains. Note: EF is affected by heat, stress and dehydration.',
  balance: 'Average left/right power balance for the activity. 50/50 is perfectly even. A consistent imbalance may indicate a bike fit issue or muscle imbalance between legs.',
  pace: 'Average pace (min/km) for the activity.',
  stride: 'Average stride length for the activity.',
  climbing: 'Total elevation gained during the activity.',
  calories: 'Estimated energy expenditure in kilocalories. Calculated from power data (joules) if available, otherwise estimated from heart rate.'
};

/** Every stat card whose input the activity carries, in display order. */
function statCards(activityData, isRunning, isPaceSport, maxCadence, paceText, formatDuration) {
  const a = activityData;
  const cards = [];

  if ((a.moving_time || a.elapsed_time) > 0) {
    cards.push({ key: 'duration', icon: Clock, iconCls: 'text-gray-600',
      value: formatDuration(a.moving_time || a.elapsed_time), label: 'Duration', tooltip: TOOLTIPS.duration });
  }
  if (a.distance > 0) {
    cards.push({ key: 'distance', icon: Route, iconCls: 'text-emerald-600',
      value: (a.distance / 1000).toFixed(2), label: 'Distance (km)', tooltip: TOOLTIPS.distance });
  }
  if ((a.icu_average_watts || a.average_watts) > 0) {
    cards.push({ key: 'avgPower', icon: Gauge, iconCls: 'text-blue-600',
      value: `${Math.round(a.icu_average_watts || a.average_watts)}W`, label: 'Avg Power', tooltip: TOOLTIPS.avgPower });
  }
  if ((a.icu_weighted_avg_watts || a.weighted_average_watts) > 0) {
    cards.push({ key: 'np', icon: Gauge, iconCls: 'text-purple-600',
      value: `${Math.round(a.icu_weighted_avg_watts || a.weighted_average_watts)}W`, label: 'NP (Normalized)', tooltip: TOOLTIPS.np });
  }
  if ((a.icu_max_watts || a.max_watts) > 0) {
    cards.push({ key: 'maxPower', icon: Zap, iconCls: 'text-orange-600',
      value: `${Math.round(a.icu_max_watts || a.max_watts)}W`, label: 'Max Power', tooltip: TOOLTIPS.maxPower });
  }
  if (a.average_heartrate > 0) {
    cards.push({ key: 'avgHr', icon: Heart, iconCls: 'text-red-600',
      value: Math.round(a.average_heartrate), label: 'Avg HR', tooltip: TOOLTIPS.avgHr });
  }
  if (a.max_heartrate > 0) {
    cards.push({ key: 'maxHr', icon: Heart, iconCls: 'text-red-800',
      value: Math.round(a.max_heartrate), label: 'Max HR', tooltip: TOOLTIPS.maxHr });
  }
  if (a.icu_training_load > 0) {
    cards.push({ key: 'tss', icon: Target, iconCls: 'text-orange-600',
      value: Math.round(a.icu_training_load), label: 'TSS', tooltip: TOOLTIPS.tss });
  }
  if (a.icu_intensity > 0) {
    cards.push({ key: 'intensity', icon: Flame, iconCls: 'text-orange-600',
      value: `${Math.round(a.icu_intensity)}%`, label: 'IF (Intensity)', tooltip: TOOLTIPS.intensity });
  }
  if (a.icu_variability_index > 0) {
    cards.push({ key: 'vi', icon: TrendingUp, iconCls: 'text-indigo-600',
      value: a.icu_variability_index.toFixed(2), label: 'VI (Variability)', tooltip: TOOLTIPS.vi });
  }
  if (a.icu_efficiency_factor > 0) {
    cards.push({ key: 'ef', icon: Activity, iconCls: 'text-green-600',
      value: a.icu_efficiency_factor.toFixed(2), label: 'EF (Efficiency)', tooltip: TOOLTIPS.ef });
  }
  if (a.average_cadence > 0) {
    cards.push({ key: 'avgCadence', icon: RotateCcw, iconCls: 'text-teal-600',
      value: Math.round(a.average_cadence),
      label: isRunning ? 'Avg Cadence (spm)' : 'Avg Cadence (rpm)',
      tooltip: isRunning
        ? 'Average cadence (steps per minute) for the activity.'
        : 'Average cadence (rpm) for the activity.' });
  }
  if (maxCadence > 0) {
    cards.push({ key: 'maxCadence', icon: RotateCcw, iconCls: 'text-teal-800',
      value: Math.round(maxCadence),
      label: isRunning ? 'Max Cadence (spm)' : 'Max Cadence (rpm)',
      tooltip: isRunning
        ? 'Maximum cadence (steps per minute) recorded during the activity.'
        : 'Maximum cadence (rpm) recorded during the activity.' });
  }
  if (isPaceSport && paceText) {
    cards.push({ key: 'pace', icon: Footprints, iconCls: 'text-cyan-600',
      value: paceText, label: 'Avg Pace (min/km)', tooltip: TOOLTIPS.pace });
  }
  if (isRunning && a.average_stride > 0) {
    cards.push({ key: 'stride', icon: Footprints, iconCls: 'text-cyan-800',
      value: (a.average_stride * 100).toFixed(0), label: 'Avg Stride (cm)', tooltip: TOOLTIPS.stride });
  }
  if (a.total_elevation_gain > 0) {
    cards.push({ key: 'climbing', icon: Mountain, iconCls: 'text-amber-600',
      value: Math.round(a.total_elevation_gain), label: 'Climbing (m)', tooltip: TOOLTIPS.climbing });
  }
  if (getActivityKcal(a) > 0) {
    cards.push({ key: 'calories', icon: Utensils, iconCls: 'text-rose-600',
      value: getActivityKcal(a), label: 'Calories (kcal)', tooltip: TOOLTIPS.calories });
  }
  return cards;
}

/**
 * The main stats grid — every card the activity has data for, plus the
 * L/R pedal balance bar. Data-driven; adding a metric is a new entry in
 * statCards, not a new copy of the card markup.
 */
const MainStatsGrid = ({ activityData, isRunning, isPaceSport, maxCadence, paceText, formatDuration }) => (
  <div className="grid grid-cols-2 gap-3">
    {statCards(activityData, isRunning, isPaceSport, maxCadence, paceText, formatDuration).map(card => (
      <StatCard key={card.key} {...card} />
    ))}

    {activityData.avg_lr_balance > 0 && activityData.avg_lr_balance < 100 && (
      <Tooltip text={TOOLTIPS.balance}>
        <div className="bg-white rounded-lg p-3 text-center shadow-sm col-span-2 cursor-default">
          <Scale className="h-5 w-5 text-violet-600 mx-auto mb-1" />
          <div className="flex items-center justify-center gap-1 mb-1">
            <span className="text-lg font-bold text-violet-700">{(100 - activityData.avg_lr_balance).toFixed(1)}%</span>
            <span className="text-xs text-gray-400">L</span>
            <span className="text-gray-300 mx-1">/</span>
            <span className="text-lg font-bold text-indigo-700">{activityData.avg_lr_balance.toFixed(1)}%</span>
            <span className="text-xs text-gray-400">R</span>
          </div>
          <div className="w-full h-2 rounded-full overflow-hidden bg-indigo-200 mt-1">
            <div
              className="h-full rounded-full bg-violet-500 transition-all"
              style={{ width: `${100 - activityData.avg_lr_balance}%` }}
            />
          </div>
          <div className="text-xs text-gray-500 mt-1">L/R Pedal Balance</div>
        </div>
      </Tooltip>
    )}
  </div>
);

export default MainStatsGrid;
