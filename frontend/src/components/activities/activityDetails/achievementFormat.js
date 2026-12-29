/**
 * Formatting for icu_achievements entries. FTP_UP/LTHR_UP achievements
 * are phrased as comparisons against the athlete's CURRENT ftp/lthr —
 * the values at the time of the activity are history by the time the
 * user reads them.
 */

const TYPE_LABELS = {
  BEST_POWER: 'Best Power',
  BEST_PACE: 'Best Pace',
  pr: 'PR'
};

/** "Xm42s" style duration for the effort behind an achievement. */
function effortTime(secs) {
  const minutes = Math.floor(secs / 60);
  const seconds = secs % 60;
  return seconds > 0 ? `${minutes}m${seconds}s` : `${minutes}m`;
}

function comparisonValues(achievement, ftp, lthr, rollingFtp) {
  const isFtp = achievement.type === 'FTP_UP';
  return {
    isFtp,
    currentValue: isFtp ? ftp : lthr,
    newValue: isFtp ? rollingFtp : (achievement.value || null)
  };
}

/** Short type label — "FTP Increased", "Best Power", ... */
export function formatAchievementType(achievement, ftp, lthr, rollingFtp) {
  if (!achievement.type) return 'Achievement';

  const isFtp = achievement.type === 'FTP_UP';
  const isLthr = achievement.type === 'LTHR_UP';

  if (!isFtp && !isLthr) {
    return TYPE_LABELS[achievement.type] || achievement.type.replace(/_/g, ' ');
  }

  const { currentValue, newValue } = comparisonValues(achievement, ftp, lthr, rollingFtp);
  if (!newValue || !currentValue) {
    return isFtp ? 'FTP Updated' : 'LTHR Updated';
  }

  const delta = newValue - currentValue;
  if (delta > 0) return isFtp ? 'FTP Increased' : 'LTHR Increased';
  if (delta < 0) return isFtp ? 'FTP Decreased' : 'LTHR Decreased';
  return isFtp ? 'FTP Already Current' : 'LTHR Already Current';
}

/** Headline message — "FTP 312w from 20m at 315w", "Best 5m power: 400w". */
export function formatAchievementWithComparison(achievement, ftp, lthr, rollingFtp) {
  const isFtp = achievement.type === 'FTP_UP';
  const isLthr = achievement.type === 'LTHR_UP';

  if (!isFtp && !isLthr) {
    if (achievement.message) return achievement.message;
    if (achievement.type === 'BEST_POWER' && achievement.watts && achievement.secs) {
      return `Best ${effortTime(achievement.secs)} power: ${achievement.watts}w`;
    }
    if (achievement.type === 'BEST_PACE' && achievement.pace && achievement.distance) {
      return `Best pace: ${achievement.pace} for ${achievement.distance}km`;
    }
    return achievement.type || 'Achievement';
  }

  const { currentValue, newValue } = comparisonValues(achievement, ftp, lthr, rollingFtp);
  if (!newValue || !currentValue) {
    if (isFtp && achievement.watts && achievement.secs) {
      return `FTP ${newValue}w from ${effortTime(achievement.secs)} at ${achievement.watts}w`;
    }
    if (isLthr && newValue) {
      return `LTHR ${newValue} bpm`;
    }
    return achievement.type || 'Achievement';
  }

  if (isFtp && achievement.watts && achievement.secs) {
    return `FTP ${newValue}w from ${effortTime(achievement.secs)} at ${achievement.watts}w`;
  }
  if (isLthr) {
    return `LTHR ${newValue} bpm`;
  }
  return achievement.type || 'Achievement';
}

/** The "Update FTP: 290w→312w(+22w)" comparison line, or null when the
 *  achievement is not an FTP/LTHR change or cannot be compared. */
export function getAchievementComparison(achievement, ftp, lthr, rollingFtp) {
  const isFtp = achievement.type === 'FTP_UP';
  const isLthr = achievement.type === 'LTHR_UP';
  if (!isFtp && !isLthr) return null;

  const { currentValue, newValue } = comparisonValues(achievement, ftp, lthr, rollingFtp);
  if (!newValue || !currentValue) return null;

  const delta = newValue - currentValue;
  const unit = isFtp ? 'w' : ' bpm';

  if (newValue === currentValue) {
    return {
      text: `Your ${isFtp ? 'FTP' : 'LTHR'} is already your current`,
      isAtCurrent: true
    };
  }

  return {
    text: `Update ${isFtp ? 'FTP' : 'LTHR'}: ${currentValue}${unit}→${newValue}${unit}(${delta > 0 ? '+' : ''}${delta}${unit})`,
    delta,
    isAtCurrent: false
  };
}
