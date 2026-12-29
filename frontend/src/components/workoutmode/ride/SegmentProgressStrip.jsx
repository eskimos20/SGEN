import { ChevronRight } from 'lucide-react';
import { zoneColor } from '../../../workoutmode/session/WorkoutTimeline';
import { fmt, segLabel } from './rideFormat';

/** Progress bar for the active segment plus a preview of the next. */
const SegmentProgressStrip = ({ seg, segIdx, segments, segZone, segProgress, sessionState, immersive }) => {
  const nextSeg = segIdx >= 0 ? segments[segIdx + 1] : null;
  return (
    <div className={`${immersive ? 'mt-2' : 'mt-3'} flex-shrink-0`}>
      <div className="flex items-center justify-between mb-1.5">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-gray-400 font-medium">
            Segment {segIdx + 1} of {segments.length}
          </div>
          <div className="font-semibold truncate" style={{ color: segZone?.color }}>
            {segLabel(seg)}
            <span className="text-gray-400 font-normal ml-2">{sessionState.targetWatts ?? '—'} W target</span>
            {sessionState.ergCapable === false && (
              <span className="text-amber-600 font-normal ml-2 text-xs">(advisory — trainer ignores ERG)</span>
            )}
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          <div className={`${immersive ? 'text-lg' : 'text-xl sm:text-2xl'} font-bold tabular-nums text-gray-900`}>{fmt(Math.max(0, Math.ceil((sessionState.segmentRemainingSec ?? 0) - 0.001)))}</div>
          <div className="text-[10px] uppercase tracking-wider text-gray-400">remaining</div>
        </div>
      </div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300 ease-linear"
          style={{ width: `${segProgress * 100}%`, backgroundColor: segZone?.color || '#3b82f6' }}
        />
      </div>
      {nextSeg && (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
          <ChevronRight size={13} className="text-gray-400" />
          Next: <span className="font-medium" style={{ color: zoneColor((nextSeg.startPct + nextSeg.endPct) / 2).color }}>
            {segLabel(nextSeg)}
          </span>
          <span className="text-gray-400">· {fmt(nextSeg.duration)}</span>
        </div>
      )}
    </div>
  );
};

export default SegmentProgressStrip;
