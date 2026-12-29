import { Trophy } from 'lucide-react';
import {
  formatAchievementType,
  formatAchievementWithComparison,
  getAchievementComparison
} from './achievementFormat';

/** Records/achievements the activity set, with FTP/LTHR changes phrased
 *  as comparisons against the athlete's current values. */
const AchievementsSection = ({ achievements, ftp, lthr, rollingFtp }) => (
  <div className="bg-yellow-50 rounded-lg p-4 border border-yellow-200">
    <h4 className="font-medium text-yellow-900 mb-3 flex items-center gap-2">
      <Trophy className="h-5 w-5 text-yellow-600" />
      Achievements
    </h4>
    <div className="grid grid-cols-1 gap-2">
      {achievements.map((achievement, idx) => {
        const achievementMessage = formatAchievementWithComparison(achievement, ftp, lthr, rollingFtp);
        const comparison = getAchievementComparison(achievement, ftp, lthr, rollingFtp);

        return (
          <div
            key={idx}
            className="bg-white rounded-lg border border-yellow-300 p-3"
          >
            <div className="flex items-center gap-1 mb-1">
              <Trophy className="h-3 w-3 text-yellow-500" />
              <span className="text-xs font-medium text-yellow-700">
                {formatAchievementType(achievement, ftp, lthr, rollingFtp)}
              </span>
            </div>
            <p className="text-sm font-semibold text-gray-900 mb-1">{achievementMessage || 'Achievement unlocked'}</p>
            {comparison && (
              <p className={`text-xs ${comparison.isAtCurrent ? 'text-gray-600' : comparison.delta > 0 ? 'text-green-600' : 'text-red-600'}`}>
                {comparison.text}
              </p>
            )}
          </div>
        );
      })}
    </div>
  </div>
);

export default AchievementsSection;
