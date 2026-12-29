import { Trophy, TrendingUp, Heart, Zap, Award, Check, X } from 'lucide-react';
import { getSportEmoji } from '../../utils/sportTypeUtils';
import { formatAchievementMessage } from '../../utils/achievementFormat';

const getAchievementIcon = (type) => {
  switch (type) {
    case 'FTP_UP':
      return <TrendingUp className="h-5 w-5 text-blue-600" />;
    case 'LTHR_UP':
      return <Heart className="h-5 w-5 text-red-600" />;
    case 'BEST_POWER':
      return <Zap className="h-5 w-5 text-yellow-600" />;
    case 'BEST_PACE':
      return <Award className="h-5 w-5 text-green-600" />;
    default:
      return <Trophy className="h-5 w-5 text-purple-600" />;
  }
};

const getAchievementColor = (type) => {
  switch (type) {
    case 'FTP_UP':
      return 'bg-blue-50 border-blue-200';
    case 'LTHR_UP':
      return 'bg-red-50 border-red-200';
    case 'BEST_POWER':
      return 'bg-yellow-50 border-yellow-200';
    case 'BEST_PACE':
      return 'bg-green-50 border-green-200';
    default:
      return 'bg-purple-50 border-purple-200';
  }
};

/** One achievement row: message, FTP/LTHR value comparison and the
 *  accept/skip actions for updatable types. */
const AchievementCard = ({ achievement, isProcessing, responded, onAccept, onDismiss }) => {
  const isFtp = achievement.achievementType === 'FTP_UP';
  const isLthr = achievement.achievementType === 'LTHR_UP';
  const canUpdate = isFtp || isLthr;
  const oldValue = isFtp ? achievement.oldFtpValue : achievement.oldLthrValue;
  const newValue = isFtp ? achievement.newFtpValue : achievement.newLthrValue;
  const delta = newValue && oldValue ? newValue - oldValue : null;
  const unit = isFtp ? 'w' : ' bpm';
  const isAtCurrent = oldValue && newValue && newValue === oldValue;

  return (
    <div
      className={`bg-white rounded-lg sm:shadow-sm border-2 p-3 sm:p-4 hover:shadow-md transition-shadow ${getAchievementColor(achievement.achievementType)}`}
    >
      <div className="flex items-start gap-4">
        <div className="flex-shrink-0 mt-1">
          {getAchievementIcon(achievement.achievementType)}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-2xl">{getSportEmoji(achievement.sportType)}</span>
            <div>
              <h3 className="font-semibold text-gray-900">{achievement.activityName}</h3>
              <p className="text-sm text-gray-600">{achievement.achievementDate}</p>
            </div>
          </div>

          <div className="bg-white/50 rounded-lg p-2 sm:p-3 mb-2">
            <p className="text-sm font-medium text-gray-900">
              {formatAchievementMessage(achievement)}
            </p>
          </div>

          {canUpdate && oldValue && newValue && (
            <div className="flex items-center gap-2 text-xs text-gray-600 mb-3">
              <span className="font-medium">Update {isFtp && achievement.indoor ? 'Indoor FTP' : isFtp ? 'FTP' : 'LTHR'}:</span>
              <span className="font-mono">{oldValue}{unit}</span>
              <span>→</span>
              <span className="font-mono font-bold text-gray-900">{newValue}{unit}</span>
              {delta !== null && (
                <span className={delta > 0 ? 'text-green-600 font-medium' : 'text-red-600 font-medium'}>
                  ({delta > 0 ? '+' : ''}{delta}{unit})
                </span>
              )}
            </div>
          )}

          {canUpdate && (
            <div className="flex gap-2 items-center">
              {responded === 'accepted' ? (
                <p className="text-sm font-medium text-green-700">
                  ✓ Your {isFtp ? 'FTP' : 'LTHR'} is now updated to {newValue}{unit}
                </p>
              ) : responded === 'dismissed' ? (
                <p className="text-sm text-gray-500">
                  Skipped – no changes made
                </p>
              ) : isAtCurrent ? (
                <p className="text-sm font-medium text-gray-700 flex items-center gap-1">
                  <Check className="h-3 w-3 text-green-600" />
                  Your {isFtp ? 'FTP' : 'LTHR'} is already your current
                </p>
              ) : (
                <>
                  <button
                    onClick={() => onAccept(achievement)}
                    disabled={isProcessing}
                    className="flex-1 sm:flex-none bg-purple-600 text-white font-semibold py-1.5 px-4 rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm flex items-center justify-center gap-1"
                  >
                    {isProcessing ? 'Updating...' : (<><Check className="h-3 w-3" />Update</>)}
                  </button>
                  <button
                    onClick={() => onDismiss(achievement)}
                    disabled={isProcessing}
                    className="flex-1 sm:flex-none bg-gray-100 text-gray-700 font-semibold py-1.5 px-4 rounded-lg hover:bg-gray-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm flex items-center justify-center gap-1"
                  >
                    <X className="h-3 w-3" />Skip
                  </button>
                </>
              )}
            </div>
          )}

          <div className={`flex items-center gap-2 text-xs text-gray-600 ${canUpdate ? 'mt-2' : ''}`}>
            <span className="font-medium">{achievement.sportType}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AchievementCard;
