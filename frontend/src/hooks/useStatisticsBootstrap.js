import { useEffect } from 'react';
import {
  fetchAthleteProfile,
  checkOpenAI,
  fetchCurrentUser as fetchCurrentUserAPI
} from '../services/statisticsService';

/** The page's one-shot loads: current user, athlete profile, OpenAI
 *  availability. Failures are logged and leave sensible defaults —
 *  the page still works without them. */
export function useStatisticsBootstrap({ hasIntervalsConfig, setCurrentUser, setAthleteProfile, setLoadingProfile, setHasOpenAI }) {
  useEffect(() => {
    fetchCurrentUserAPI()
      .then(setCurrentUser)
      .catch(err => console.warn('Statistics: current user fetch failed', err));
  }, [setCurrentUser]);

  useEffect(() => {
    checkOpenAI()
      .then(setHasOpenAI)
      .catch(err => {
        console.warn('Statistics: OpenAI status check failed', err);
        setHasOpenAI(false);
      });

    fetchAthleteProfile(hasIntervalsConfig)
      .then(setAthleteProfile)
      .catch(err => console.warn('Statistics: athlete profile fetch failed', err))
      .finally(() => setLoadingProfile(false));
  }, [hasIntervalsConfig, setHasOpenAI, setAthleteProfile, setLoadingProfile]);

  const refetchAthleteProfile = () => {
    fetchAthleteProfile(hasIntervalsConfig)
      .then(setAthleteProfile)
      .catch(err => console.warn('Statistics: athlete profile refetch failed', err));
  };

  return { refetchAthleteProfile };
}
