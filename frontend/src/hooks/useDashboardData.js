import { useState, useEffect } from 'react';
import api from '../api/axios';

/** Dashboard data loading: athlete profile, AI usage, the unseen-version
 *  check and pending achievements. Every piece is a non-critical widget —
 *  failures are logged and leave the widget hidden rather than breaking
 *  the page. */
export const useDashboardData = (authLoading, hasIntervalsConfig, hasOpenAIConfig) => {
  const [athleteProfile, setAthleteProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [aiUsage, setAiUsage] = useState(null);
  const [showVersionNotifier, setShowVersionNotifier] = useState(false);
  const [pendingAchievements, setPendingAchievements] = useState([]);

  useEffect(() => {
    if (authLoading) return;
    if (!hasIntervalsConfig) {
      setLoadingProfile(false);
      return;
    }

    const fetchProfile = async () => {
      try {
        const response = await api.get('/statistics/athlete-profile');
        setAthleteProfile(response.data);
      } catch (err) {
        console.error('Failed to fetch athlete profile:', err);
      } finally {
        setLoadingProfile(false);
      }
    };
    fetchProfile();

    if (hasOpenAIConfig) {
      const fetchAiUsage = async () => {
        try {
          const response = await api.get('/statistics/my-ai-usage');
          setAiUsage(response.data);
        } catch (err) {
          console.error('Failed to fetch AI usage:', err);
        }
      };
      fetchAiUsage();
    }

    const checkVersion = async () => {
      try {
        const versionResponse = await api.get('/statistics/current-version');
        const currentVersion = versionResponse.data.version;
        const response = await api.get(`/statistics/version-seen/${currentVersion}`);
        if (!response.data.hasSeen) {
          setShowVersionNotifier(true);
        }
      } catch (error) {
        console.error('Failed to check version:', error);
      }
    };
    checkVersion();

    const checkAchievements = async () => {
      try {
        const response = await api.get('/statistics/pending-achievements');
        const pending = response.data.pending;
        if (pending && pending.length > 0) {
          setPendingAchievements(pending);
        }
      } catch (error) {
        console.error('Failed to check achievements:', error);
      }
    };
    checkAchievements();
  }, [authLoading, hasIntervalsConfig, hasOpenAIConfig]);

  const refreshProfile = async () => {
    try {
      const response = await api.get('/statistics/athlete-profile');
      setAthleteProfile(response.data);
    } catch (err) {
      console.error('Failed to refresh athlete profile:', err);
    }
  };

  const handleAcceptAchievement = (achievementId) => {
    setPendingAchievements(prev => prev.filter(a => a.id !== achievementId));
    // FTP/LTHR may have changed upstream — reflect it in the greeting.
    refreshProfile();
  };

  const handleDismissAchievement = (achievementId) => {
    setPendingAchievements(prev => prev.filter(a => a.id !== achievementId));
  };

  return {
    athleteProfile, loadingProfile, aiUsage,
    showVersionNotifier, setShowVersionNotifier,
    pendingAchievements, handleAcceptAchievement, handleDismissAchievement,
  };
};
