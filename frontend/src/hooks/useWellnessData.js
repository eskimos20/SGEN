import { useState, useEffect } from 'react';
import { fetchWellnessData } from '../utils/fitnessService';
import { fetchPowerCurveHistory } from '../services/statisticsService';

const formatLocalDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Wellness rows plus the power curve for the trailing `wellnessDays`
 *  window — they share the period, so they load together. The power
 *  curve is best-effort: wellness still renders when it fails. */
export function useWellnessData({ wellnessDays, hasIntervalsConfig, preferenceReady }) {
  const [wellnessData, setWellnessData] = useState([]);
  const [loadingWellness, setLoadingWellness] = useState(false);
  const [powerCurveHistory, setPowerCurveHistory] = useState(null);
  const [loadingPowerCurve, setLoadingPowerCurve] = useState(false);

  useEffect(() => {
    if (!preferenceReady || !hasIntervalsConfig) return;

    let cancelled = false;
    const load = async () => {
      setLoadingWellness(true);
      setLoadingPowerCurve(true);
      try {
        const endDate = new Date();
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - wellnessDays);

        const oldest = formatLocalDate(startDate);
        const newest = formatLocalDate(endDate);

        const [wellness, powerCurve] = await Promise.all([
          fetchWellnessData(oldest, newest),
          fetchPowerCurveHistory(oldest, newest).catch(err => {
            console.warn('Failed to fetch power curve history:', err);
            return null;
          })
        ]);

        if (cancelled) return;
        setWellnessData(wellness);
        setPowerCurveHistory(powerCurve);
      } catch (err) {
        console.error('Failed to fetch wellness data:', err);
        if (!cancelled) {
          setWellnessData([]);
          setPowerCurveHistory(null);
        }
      } finally {
        if (!cancelled) {
          setLoadingWellness(false);
          setLoadingPowerCurve(false);
        }
      }
    };

    load();
    return () => { cancelled = true; };
  }, [wellnessDays, hasIntervalsConfig, preferenceReady]);

  return { wellnessData, loadingWellness, powerCurveHistory, loadingPowerCurve };
}
