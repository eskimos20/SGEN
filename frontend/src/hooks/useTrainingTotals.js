import { useState, useEffect } from 'react';
import { format, subMonths, differenceInCalendarDays, parseISO } from 'date-fns';
import { fetchTrainingTotalsActivities } from '../services/statisticsService';

/**
 * Training Totals activities for their own date range, independent of
 * the Fitness & Form slider. An inverted range is a user error and
 * reported instead of fetched.
 */
export function useTrainingTotals({ hasIntervalsConfig }) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [oldest, setOldest] = useState(() => format(subMonths(new Date(), 1), 'yyyy-MM-dd'));
  const [newest, setNewest] = useState(() => format(new Date(), 'yyyy-MM-dd'));

  useEffect(() => {
    if (!hasIntervalsConfig) return undefined;
    if (!oldest || !newest || oldest > newest) {
      setActivities([]);
      setError('Start date must be on or before end date.');
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    fetchTrainingTotalsActivities(oldest, newest)
      .then((result) => {
        if (!cancelled) setActivities(result);
      })
      .catch((err) => {
        console.warn('Failed to fetch training totals:', err);
        if (!cancelled) {
          setActivities([]);
          setError('Could not load training totals for this period.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [hasIntervalsConfig, oldest, newest]);

  const periodDays = oldest && newest && oldest <= newest
    ? differenceInCalendarDays(parseISO(newest), parseISO(oldest)) + 1
    : 0;

  return { activities, loading, error, oldest, newest, setOldest, setNewest, periodDays };
}
