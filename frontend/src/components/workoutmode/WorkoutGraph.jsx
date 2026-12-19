import { useMemo } from 'react';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';

/**
 * WorkoutGraph — the full workout as zone-colored bars with a
 * time-following cursor. TrainerRoad-style: bars = segments, height =
 * %FTP (peak-scaled), a vertical cursor sweeps left→right with
 * elapsed time, and the active segment glows.
 */
const WorkoutGraph = ({ timeline, elapsedSec = 0, maxPct = 0 }) => {
  const segments = timeline?.segments || [];
  const total = timeline?.totalSec || 1;
  const scale = Math.max(120, maxPct, ...segments.map((s) => Math.max(s.startPct, s.endPct))) * 1.15;

  const cursorX = `${Math.min(100, (elapsedSec / total) * 100)}%`;

  const bars = useMemo(() => segments.map((s, i) => {
    const midPct = (s.startPct + s.endPct) / 2;
    const { color } = zoneColor(midPct);
    const left = (s.startSec / total) * 100;
    const width = (s.duration / total) * 100;
    const hTop = (Math.max(s.startPct, s.endPct) / scale) * 100;
    const active = elapsedSec >= s.startSec && elapsedSec < s.endSec;
    // Ramps render as trapezoids via clip-path.
    const low = (Math.min(s.startPct, s.endPct) / scale) * 100;
    const clip = s.isRamp
      ? s.endPct > s.startPct
        ? `polygon(0 ${100 - low}%, 100% 0, 100% 100%, 0 100%)`
        : `polygon(0 0, 100% ${100 - low}%, 100% 100%, 0 100%)`
      : 'none';
    return { i, left, width, hTop, color, active, clip, s };
  }), [segments, total, scale, elapsedSec]);

  return (
    <div className="relative w-full h-48 sm:h-56 bg-gray-900/60 rounded-xl overflow-hidden border border-gray-800">
      {/* Bars */}
      <div className="absolute inset-x-3 bottom-8 top-3 flex">
        {bars.map(({ i, left, width, hTop, color, active, clip, s }) => (
          <div
            key={i}
            className="absolute bottom-0 transition-all"
            style={{ left: `${left}%`, width: `${width}%`, height: `${hTop}%`, padding: '0 1px' }}
          >
            <div
              className="w-full h-full rounded-t-sm"
              style={{
                backgroundColor: color,
                clipPath: clip,
                opacity: elapsedSec > 0 && !active && elapsedSec >= s.endSec ? 0.35 : active ? 1 : 0.75,
                boxShadow: active ? `0 0 12px ${color}80` : 'none',
              }}
            />
          </div>
        ))}
      </div>

      {/* Cursor */}
      <div
        className="absolute top-0 bottom-0 w-0.5 bg-white/90 z-10 transition-[left] duration-1000 ease-linear"
        style={{ left: cursorX }}
      >
        <div className="absolute -top-0 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-white" />
      </div>

      {/* Time ticks */}
      <div className="absolute bottom-1 inset-x-3 flex justify-between text-[10px] text-gray-500">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const s = Math.round(total * f);
          const m = Math.floor(s / 60);
          return <span key={f}>{m}:{(s % 60).toString().padStart(2, '0')}</span>;
        })}
      </div>
    </div>
  );
};

export default WorkoutGraph;
