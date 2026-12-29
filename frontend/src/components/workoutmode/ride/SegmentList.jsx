import { zoneColor } from '../../../workoutmode/session/WorkoutTimeline';
import { fmt, segLabel, segWatts } from './rideFormat';

/** TrainingPeaks-style step column with the live step highlighted;
 *  hidden on narrow portrait widths. A window of 15 steps starting
 *  at the active one "follows" the ride without ever scrolling the
 *  page, and done steps fall off the top. */
const SegmentList = ({ segments, segIdx, totalSec, elapsedF, biasWatts, ftp, immersive }) => (
  <aside className={`hidden sm:flex w-44 flex-col bg-white border border-gray-200 shadow-sm overflow-hidden ${immersive ? '' : 'rounded-xl'}`}>
    <div className="px-2.5 py-1.5 text-[10px] uppercase tracking-wider text-gray-400 font-medium border-b border-gray-100 flex justify-between flex-shrink-0">
      <span>Workout</span>
      <span className="tabular-nums">{segIdx >= 0 ? `${segIdx + 1}/` : ''}{segments.length}</span>
    </div>
    <div className="flex-1 min-h-0 overflow-y-auto">
      {segments.slice(Math.max(0, segIdx), Math.max(0, segIdx) + 15).map((s, j) => {
        const i = Math.max(0, segIdx) + j;
        const mid = (s.startPct + s.endPct) / 2;
        const { color } = zoneColor(mid);
        const active = i === segIdx;
        return (
          <div
            key={i}
            className={`flex items-center gap-1.5 px-2 py-1.5 border-l-[3px] text-xs ${
              active ? 'bg-gray-50 font-semibold' : ''
            }`}
            style={{ borderLeftColor: color }}
          >
            <span className="tabular-nums text-gray-400 w-9 flex-shrink-0">{fmt(s.duration)}</span>
            <span className="truncate flex-1" style={{ color }}>{segLabel(s)}</span>
            <span className="tabular-nums text-gray-600 flex-shrink-0">{segWatts(s, i, segIdx, biasWatts, ftp)}w</span>
          </div>
        );
      })}
    </div>
    <div className="px-2.5 py-1.5 border-t border-gray-100 text-[10px] text-gray-400 tabular-nums flex justify-between flex-shrink-0">
      <span>Remaining</span>
      <span>{fmt(Math.max(0, (totalSec || 0) - elapsedF))}</span>
    </div>
  </aside>
);

export default SegmentList;
