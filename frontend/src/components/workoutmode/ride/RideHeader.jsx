import { X } from 'lucide-react';
import { fmt } from './rideFormat';

/** Non-immersive header bar — in immersive mode the elapsed chip and
 *  exit button float over the graph instead. */
const RideHeader = ({ workout, segments, session, finished, paused, autoPaused, started, elapsed, onExit }) => (
  <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 flex items-center justify-between flex-shrink-0 px-4 py-2 sm:px-6 sm:py-3">
    <div className="min-w-0">
      <h2 className="text-base sm:text-lg font-semibold text-gray-900 truncate">{workout.name}</h2>
      <div className="text-xs sm:text-sm text-gray-500">
        FTP {workout.ftp} W · {fmt(workout.timeline.totalSec)} · {segments.length} segments
      </div>
    </div>
    <div className="flex items-center gap-3">
      {session && !finished && (
        <div className="text-right">
          <div className="text-xl sm:text-2xl font-bold tabular-nums text-gray-900">
            {!started ? (
              <span className="text-sm sm:text-base font-semibold text-red-600 animate-pulse">Start Pedaling – </span>
            ) : (paused || autoPaused) && (
              <span className="text-sm sm:text-base font-semibold text-red-600 animate-pulse">Paused – </span>
            )}
            {fmt(elapsed)}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-gray-400">elapsed</div>
        </div>
      )}
      <button onClick={onExit} className="p-2 text-gray-400 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition">
        <X size={22} />
      </button>
    </div>
  </div>
);

export default RideHeader;
