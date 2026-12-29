import { useState, useEffect } from 'react';
import api from '../../../api/axios';

const DEFAULT_CONFIG = {
  activityType: 'Cycling',
  dailyMinutes: { Mon: '', Tue: '', Wed: '', Thu: '', Fri: '', Sat: '', Sun: '' },
  dailyMinutesMin: { Mon: '', Tue: '', Wed: '', Thu: '', Fri: '', Sat: '', Sun: '' },
  startDate: new Date().toISOString().split('T')[0],
  endDate: new Date().toISOString().split('T')[0],
  workoutDays: [],
  hardDays: [],
  hardCategories: [],
  deloadWeek: { enabled: false, position: 'start', buildWeeks: 3, deloadPercent: 60 },
  progressiveWeekLoad: false,
  weekParity: 'all',
  indoor: false
};

const normalizeDeloadWeek = (value, fallback) => {
  const base = value ?? fallback ?? { enabled: false, position: 'start', buildWeeks: 3, deloadPercent: 60 };
  const buildWeeksCandidate = Number(base.buildWeeks ?? base.cycle ?? 3);
  const deloadPercentCandidate = Number(base.deloadPercent ?? 60);
  return {
    enabled: !!base.enabled,
    position: base.position || 'start',
    buildWeeks: Number.isFinite(buildWeeksCandidate) && buildWeeksCandidate > 0 ? buildWeeksCandidate : 3,
    deloadPercent: Number.isFinite(deloadPercentCandidate) && deloadPercentCandidate >= 0 && deloadPercentCandidate <= 100 ? deloadPercentCandidate : 60
  };
};

/**
 * Form model for TrainingPlanConfig: the config state, its persistence
 * (load saved preferences / submit), and every field mutation handler.
 * The component itself only composes sections.
 */
export function useTrainingPlanConfig(initialConfig, athleteProfile, onComplete) {
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedDays, setExpandedDays] = useState(new Set());
  const [hardCategoriesForDay, setHardCategoriesForDay] = useState({});
  const [sportSettings, setSportSettings] = useState(athleteProfile?.sportSettings || []);

  useEffect(() => {
    const loadPreferences = async () => {
      try {
        if (athleteProfile?.sportSettings) {
          setSportSettings(athleteProfile.sportSettings);
        }

        // If initialConfig is provided (user went back), use it
        if (initialConfig) {
          setConfig(prev => ({
            ...prev,
            ...initialConfig,
            deloadWeek: normalizeDeloadWeek(initialConfig.deloadWeek, prev.deloadWeek),
            progressiveWeekLoad: initialConfig.progressiveWeekLoad ?? prev.progressiveWeekLoad
          }));
          if (initialConfig.daySpecificHardCategories) {
            setHardCategoriesForDay(initialConfig.daySpecificHardCategories);
          }
          setIsLoading(false);
          return;
        }

        const response = await api.get('/statistics/training-preferences');
        if (response.data) {
          setConfig(prev => ({
            ...prev,
            activityType: response.data.activityType || prev.activityType,
            dailyMinutes: response.data.dailyMinutes || prev.dailyMinutes,
            dailyMinutesMin: response.data.dailyMinutesMin || prev.dailyMinutesMin,
            workoutDays: response.data.workoutDays || [],
            hardDays: response.data.hardDays || [],
            hardCategories: response.data.hardCategories || [],
            deloadWeek: normalizeDeloadWeek(response.data.deloadWeek, prev.deloadWeek),
            progressiveWeekLoad: response.data.progressiveWeekLoad ?? prev.progressiveWeekLoad,
            weekParity: response.data.weekParity || prev.weekParity,
            indoor: response.data.indoor ?? prev.indoor
          }));

          if (response.data.daySpecificHardCategories) {
            setHardCategoriesForDay(response.data.daySpecificHardCategories);
          }
        }
      } catch (err) {
        // No saved preferences yet — the defaults already in state apply.
      } finally {
        setIsLoading(false);
      }
    };
    loadPreferences();
  }, [initialConfig, athleteProfile]);

  // When `indoor` is true the indoor FTP is used, falling back to regular
  // FTP when not configured.
  const getFtpStatus = (activityType, indoor = config.indoor) => {
    if (!sportSettings || sportSettings.length === 0) {
      return { hasFtp: false, ftp: null, isDefault: true };
    }

    const sportTypeKey = activityType === 'Running' ? 'Run' : 'Ride';
    const settings = sportSettings.find(setting =>
      setting.types && setting.types.some(type => type === sportTypeKey)
    );

    const baseFtp = settings?.ftp || 0;
    const indoorFtp = settings?.indoor_ftp || 0;
    const effectiveFtp = indoor && indoorFtp > 0 ? indoorFtp : baseFtp;
    const hasFtp = !!(settings && effectiveFtp > 0);
    const ftp = hasFtp ? effectiveFtp : (activityType === 'Running' ? 240 : 275);

    return { hasFtp, ftp, isDefault: !hasFtp, hasIndoorFtp: indoorFtp > 0 };
  };

  const toggleDay = (dayKey, type) => {
    setConfig(prev => {
      const field = type === 'workout' ? 'workoutDays' : 'hardDays';
      const current = prev[field];
      if (current.includes(dayKey)) {
        return { ...prev, [field]: current.filter(d => d !== dayKey) };
      }
      return { ...prev, [field]: [...current, dayKey] };
    });
  };

  const updateDeloadWeek = (patch) => {
    setConfig(prev => ({ ...prev, deloadWeek: { ...prev.deloadWeek, ...patch } }));
  };

  const handleDeloadToggle = (enabled) => {
    setConfig(prev => ({
      ...prev,
      ...(enabled ? { weekParity: 'all' } : {}),
      deloadWeek: { ...prev.deloadWeek, enabled }
    }));
  };

  const handleWeekParityChange = (weekParity) => {
    setConfig(prev => ({ ...prev, weekParity }));
  };

  const toggleDayExpanded = (dayKey) => {
    setExpandedDays(prev => {
      const newSet = new Set(prev);
      if (newSet.has(dayKey)) {
        newSet.delete(dayKey);
      } else {
        newSet.add(dayKey);
      }
      return newSet;
    });
  };

  const handleMinutesRangeChange = (dayKey, range) => {
    setConfig(prev => ({
      ...prev,
      dailyMinutes: { ...prev.dailyMinutes, [dayKey]: range.max },
      dailyMinutesMin: { ...prev.dailyMinutesMin, [dayKey]: range.min }
    }));
  };

  const toggleHardEasy = (dayKey) => {
    if (!config.workoutDays.includes(dayKey)) return;

    if (config.hardDays.includes(dayKey)) {
      // Switching to Easy clears the day's categories.
      setConfig(prev => ({ ...prev, hardDays: prev.hardDays.filter(d => d !== dayKey) }));
      setHardCategoriesForDay(prev => {
        const newCategories = { ...prev };
        delete newCategories[dayKey];
        return newCategories;
      });
    } else {
      setConfig(prev => ({ ...prev, hardDays: [...prev.hardDays, dayKey] }));
    }
  };

  const toggleDayCategory = (dayKey, categoryKey) => {
    setHardCategoriesForDay(prev => {
      const dayCategories = prev[dayKey] || [];
      if (dayCategories.includes(categoryKey)) {
        return { ...prev, [dayKey]: dayCategories.filter(c => c !== categoryKey) };
      }
      return { ...prev, [dayKey]: [...dayCategories, categoryKey] };
    });
  };

  const toggleProgressiveWeekLoad = () => {
    setConfig(prev => ({ ...prev, progressiveWeekLoad: !prev.progressiveWeekLoad }));
  };

  const handleSubmit = async () => {
    const globalCategories = [...new Set(Object.values(hardCategoriesForDay).flat())];
    const finalConfig = {
      ...config,
      hardCategories: globalCategories,
      daySpecificHardCategories: hardCategoriesForDay
    };

    // Save preferences to database (excluding dates)
    try {
      await api.post('/statistics/training-preferences', {
        activityType: finalConfig.activityType,
        dailyMinutes: finalConfig.dailyMinutes,
        dailyMinutesMin: finalConfig.dailyMinutesMin,
        workoutDays: finalConfig.workoutDays,
        hardDays: finalConfig.hardDays,
        hardCategories: finalConfig.hardCategories,
        daySpecificHardCategories: finalConfig.daySpecificHardCategories,
        deloadWeek: finalConfig.deloadWeek,
        progressiveWeekLoad: finalConfig.progressiveWeekLoad,
        weekParity: finalConfig.weekParity,
        planStartDate: finalConfig.startDate,
        planEndDate: finalConfig.endDate
      });
    } catch (err) {
      // Preference persistence is best-effort — the config itself is
      // handed to the caller either way.
    }
    onComplete(finalConfig);
  };

  return {
    config, setConfig, isLoading, expandedDays, hardCategoriesForDay,
    getFtpStatus, toggleDay, updateDeloadWeek, handleDeloadToggle, handleWeekParityChange,
    toggleDayExpanded, handleMinutesRangeChange, toggleHardEasy, toggleDayCategory,
    toggleProgressiveWeekLoad, handleSubmit
  };
}
