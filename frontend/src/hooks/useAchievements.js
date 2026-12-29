import { useState } from 'react';
import api from '../api/axios';

const achievementKey = (a) => `${a.activityId}__${a.achievementType}`;

/** The accept and dismiss endpoints take the same achievement payload —
 *  built once here so the two actions can never drift apart. */
const buildResponsePayload = (achievement) => ({
  activityId: achievement.activityId,
  achievementType: achievement.achievementType,
  newFtpValue: achievement.newFtpValue ?? null,
  oldFtpValue: achievement.oldFtpValue ?? null,
  effortWatts: achievement.effortWatts ?? null,
  effortSeconds: achievement.effortSeconds ?? null,
  newLthrValue: achievement.newLthrValue ?? null,
  oldLthrValue: achievement.oldLthrValue ?? null,
  activityName: achievement.activityName,
  sportType: achievement.sportType,
  achievementDate: achievement.achievementDate,
  indoor: achievement.indoor ?? null,
});

/** Achievements page state: date-range fetch plus accept/dismiss bookkeeping. */
export const useAchievements = () => {
  const [startDate, setStartDate] = useState(() => {
    const date = new Date();
    date.setMonth(date.getMonth() - 1);
    return date.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [achievements, setAchievements] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [sortBy, setSortBy] = useState('date');
  const [processingIds, setProcessingIds] = useState(new Set());
  const [respondedMap, setRespondedMap] = useState({});

  const fetchAchievements = async () => {
    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const response = await api.get('/statistics/achievements', {
        params: { startDate, endDate }
      });
      setAchievements(response.data.achievements || []);
    } catch (err) {
      console.error('Failed to fetch achievements:', err);
      setError('Failed to load achievements. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const respondTo = (action, achievement) => async () => {
    const key = achievementKey(achievement);
    setProcessingIds(prev => new Set(prev).add(key));
    try {
      await api.post(`/statistics/achievement/by-activity/${action}`, buildResponsePayload(achievement));
      setRespondedMap(prev => ({ ...prev, [key]: action === 'accept' ? 'accepted' : 'dismissed' }));
    } catch (err) {
      console.error(`Failed to ${action} achievement:`, err);
      setProcessingIds(prev => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  return {
    startDate, setStartDate,
    endDate, setEndDate,
    achievements, loading, error, hasSearched,
    sortBy, setSortBy,
    processingIds, respondedMap,
    fetchAchievements,
    handleAccept: (a) => respondTo('accept', a)(),
    handleDismiss: (a) => respondTo('dismiss', a)(),
    makeKey: achievementKey,
  };
};
