import { format } from 'date-fns';

/**
 * Chart-ready rows from raw wellness entries. Form (TSB) is ctl - atl;
 * rows without either are useless to every chart and dropped here.
 */
export function buildFitnessData(wellness) {
  if (!wellness || wellness.length === 0) return [];

  return wellness
    .filter(w => w.id && (w.ctl !== undefined || w.atl !== undefined))
    .map(w => ({
      date: w.id,
      dateFormatted: format(new Date(w.id), 'MMM d'),
      ctl: w.ctl || 0,
      atl: w.atl || 0,
      form: (w.ctl || 0) - (w.atl || 0),
      rampRate: w.rampRate || 0,
      hrv: w.hrv || null,
      hrvSDNN: w.hrvSDNN || null,
      restingHR: w.restingHR || null,
      sleepHours: w.sleepSecs ? w.sleepSecs / 3600 : null,
      sleepScore: w.sleepScore || null,
      weight: w.weight || null,
      readiness: w.readiness || null,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Today's entry if present, else the most recent entry up to today.
 *  Local date — matches how intervals.icu picks "today". */
export function latestEntry(fitnessData) {
  if (fitnessData.length === 0) return null;

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const todayEntry = fitnessData.find(d => d.date === today);
  if (todayEntry) return todayEntry;

  const todayOrPast = fitnessData.filter(d => d.date <= today);
  return todayOrPast.length > 0 ? todayOrPast[todayOrPast.length - 1] : fitnessData[fitnessData.length - 1];
}

export function averageOf(rows, key) {
  const values = rows.map(d => d[key]).filter(v => v !== null && v !== undefined && !isNaN(v));
  if (values.length === 0) return null;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

// Form zone boundaries are the standard TSB bands — negative form means
// fatigue exceeds fitness, and below -30 the injury risk climbs fast.
const FORM_ZONES = [
  { max: -30, zone: 'High Risk', text: 'text-red-600', badge: 'bg-red-100 text-red-700' },
  { max: -10, zone: 'Optimal', text: 'text-amber-600', badge: 'bg-amber-100 text-amber-700' },
  { max: 5, zone: 'Grey Zone', text: 'text-gray-600', badge: 'bg-gray-100 text-gray-700' },
  { max: 25, zone: 'Transition', text: 'text-green-600', badge: 'bg-green-100 text-green-700' },
  { max: Infinity, zone: 'Fresh', text: 'text-green-600', badge: 'bg-emerald-100 text-emerald-700' },
];

/** Zone name + colors for a form value — the single source both the
 *  header badge and any future zone display must use. */
export function formZone(form) {
  return FORM_ZONES.find(z => form < z.max);
}
