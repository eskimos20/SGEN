import { useMemo } from 'react';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';

/**
 * WorkoutGraph — the full workout as zone-colored bars with a
 * time-following cursor. Bars = segments, height = %FTP
 * (peak-scaled); the cursor sweeps left→right with elapsed time and
 * the active segment glows. Light-theme variant matching SGEN.
 */
const WorkoutGraph = ({ timeline, elapsedSec = 0, biasWatts = 0, fill = false }) => {
  const segments = timeline?.segments || [];
  const total = timeline?.totalSec || 1;
  const ftp = timeline?.ftp || 1;
  const biasPct = (biasWatts / ftp) * 100;
  const scale = Math.max(120, ...segments.map((s) => Math.max(s.startPct, s.endPct))) * 1.12 + Math.max(0, biasPct);

  const cursorX = `${Math.min(100, (elapsedSec / total) * 100)}%`;

  const bars = useMemo(() => segments.map((s, i) => {
    const done = elapsedSec >= s.endSec;
    // Bias raises the effective target of everything still to ride —
    // shift active/future bars so the graph shows what you'll get.
    const shift = done ? 0 : biasPct;
    const startPct = s.startPct + shift;
    const endPct = s.endPct + shift;
    const midPct = (startPct + endPct) / 2;
    const { color } = zoneColor(midPct);
    const left = (s.startSec / total) * 100;
    const width = Math.max(0.4, (s.duration / total) * 100);
    const hTop = (Math.max(startPct, endPct) / scale) * 100;
    const low = (Math.min(startPct, endPct) / scale) * 100;
    const active = elapsedSec >= s.startSec && elapsedSec < s.endSec;
    const clip = s.isRamp
      ? endPct > startPct
        ? `polygon(0 ${100 - low}%, 100% 0, 100% 100%, 0 100%)`
        : `polygon(0 0, 100% ${100 - low}%, 100% 100%, 0 100%)`
      : 'none';
    return { i, left, width, hTop, color, active, done, clip, s };
  }), [segments, total, scale, elapsedSec, biasPct]);

  return (
    <div className={`relative w-full ${fill ? 'h-full min-h-0 rounded-none' : 'h-[clamp(7.5rem,22vh,14rem)] sm:h-full rounded-xl'} bg-gray-50 overflow-hidden border border-gray-200`}>
      {/* Bars */}
      <div className="absolute inset-x-3 top-3 bottom-7">
        {bars.map(({ i, left, width, hTop, color, active, done, clip }) => (
          <div
            key={i}
            className="absolute bottom-0"
            style={{ left: `${left}%`, width: `${width}%`, height: `${hTop}%`, padding: '0 0.5px' }}
          >
            <div
              className="w-full h-full rounded-t-[3px] transition-opacity duration-500"
              style={{
                backgroundColor: color,
                clipPath: clip,
                opacity: done ? 0.3 : 1,
                boxShadow: active ? `0 0 0 2px ${color}` : 'none',
              }}
            />
          </div>
        ))}
      </div>

      {/* Cursor — wrapped in the same inset-x-3 as the bars so 0%
          lands exactly on the first bar's left edge. */}
      <div className="absolute inset-x-3 top-0 bottom-0 pointer-events-none z-10">
        <div
          className="absolute top-0 bottom-0 w-[2px] bg-gray-900 transition-[left] duration-300 ease-linear"
          style={{ left: cursorX }}
        >
          <div className="absolute top-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-gray-900" />
        </div>
      </div>

      {/* Time axis */}
      <div className="absolute bottom-1.5 inset-x-3 flex justify-between text-[10px] font-medium text-gray-400 tabular-nums">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const s = Math.round(total * f);
          return <span key={f}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
        })}
      </div>
    </div>
  );
};

export default WorkoutGraph;
