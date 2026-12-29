// Pure formatting and sorting for the Achievements page — no React, no I/O.

/** Displayed message: prefer the upstream message, fall back to a
 *  type-specific rendering of the numeric fields. */
export const formatAchievementMessage = (achievement) => {
  // Use the message from Intervals.icu if available, not null, and not just the type name
  if (achievement.message &&
      achievement.message !== 'null' &&
      achievement.message !== null &&
      achievement.message !== achievement.achievementType) {
    return achievement.message;
  }

  const { achievementType, effortSeconds, effortWatts, newFtpValue, newLthrValue, watts, secs, distance } = achievement;

  if (achievementType === 'FTP_UP' && newFtpValue && effortWatts && effortSeconds) {
    return `FTP ${newFtpValue}w from ${formatDuration(effortSeconds)} at ${effortWatts}w`;
  }

  if (achievementType === 'LTHR_UP' && newLthrValue) {
    return `LTHR ${newLthrValue} bpm`;
  }

  if (achievementType === 'BEST_POWER' && watts && secs) {
    return `Best Power: ${watts}w for ${formatDuration(secs)}`;
  }

  if (achievementType === 'BEST_PACE' && distance && secs) {
    const distanceKm = (distance / 1000).toFixed(2);
    return `Best Pace: ${distanceKm}km in ${formatDuration(secs)}`;
  }

  // Generic fallback - show the type in a readable format
  return achievementType ? achievementType.replace(/_/g, ' ') : 'Achievement';
};

const formatDuration = (secs) => {
  const minutes = Math.floor(secs / 60);
  const seconds = secs % 60;
  return seconds > 0 ? `${minutes}m${seconds}s` : `${minutes}m`;
};

/** Primary value used when sorting by type & value. */
export const getAchievementValue = (achievement) => {
  switch (achievement.achievementType) {
    case 'FTP_UP':
      return achievement.newFtpValue || 0;
    case 'LTHR_UP':
      if (achievement.newLthrValue) {
        return achievement.newLthrValue;
      }
      // Otherwise extract BPM from message (e.g., "1h at 182 bpm")
      if (achievement.message) {
        const bpmMatch = achievement.message.match(/(\d+)\s*bpm/i);
        if (bpmMatch) {
          return parseInt(bpmMatch[1], 10);
        }
      }
      return 0;
    case 'BEST_POWER':
      return achievement.watts || 0;
    case 'BEST_PACE':
      return achievement.distance || 0;
    default:
      return 0;
  }
};

/** Duration in minutes for LTHR achievements (secondary sort key),
 *  extracted from the upstream message text. */
export const getLthrDuration = (achievement) => {
  if (achievement.achievementType !== 'LTHR_UP' || !achievement.message) {
    return 0;
  }
  const hourMatch = achievement.message.match(/(\d+)h/i);
  if (hourMatch) {
    return parseInt(hourMatch[1], 10) * 60;
  }
  const minMatch = achievement.message.match(/(\d+)m/i);
  if (minMatch) {
    return parseInt(minMatch[1], 10);
  }
  return 0;
};

/** Sort by date descending, or by type then value (LTHR: duration then
 *  bpm). Returns a new array — the input is not mutated. */
export const sortAchievements = (achievements, sortBy) => {
  if (sortBy === 'date') {
    return [...achievements].sort((a, b) =>
      new Date(b.achievementDate) - new Date(a.achievementDate)
    );
  }
  return [...achievements].sort((a, b) => {
    if (a.achievementType !== b.achievementType) {
      return a.achievementType.localeCompare(b.achievementType);
    }
    if (a.achievementType === 'LTHR_UP') {
      const durationA = getLthrDuration(a);
      const durationB = getLthrDuration(b);
      if (durationA !== durationB) {
        return durationB - durationA;
      }
      return getAchievementValue(b) - getAchievementValue(a);
    }
    return getAchievementValue(b) - getAchievementValue(a);
  });
};
