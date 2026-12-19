import { useMemo } from 'react';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';

/**
 * WorkoutGraph — the full workout as zone-colored bars with a
 * time-following cursor. Bars = segments, height = %FTP
 * (peak-scaled); the cursor sweeps left→right with elapsed time and
 * the active segment glows. Light-theme variant matching SGEN.
 */
const WorkoutGraph = ({ timeline, elapsedSec = 0, samples = [], ftp = 0 }) => {
  const segments = timeline?.segments || [];
  const total = timeline?.totalSec || 1;
  const scale = Math.max(120, ...segments.map((s) => Math.max(s.startPct, s.endPct))) * 1.12;

  const cursorX = `${Math.min(100, (elapsedSec / total) * 100)}%`;

  // Live overlays — actual power (%FTP, same scale as the bars so the
  // curve rides on top of its target) and HR (fixed 50–200 bpm range).
  // samples is a live, append-only array — length is the dep that
  // actually changes as new points arrive.
  const n = samples.length;
  const { powerLinePts, powerAreaPts } = useMemo(() => {
    if (ftp <= 0) return { powerLinePts: '', powerAreaPts: '' };
    const pts = samples
      .filter((s) => (s.power ?? 0) > 0)
      .map((s) => `${((s.sec / total) * 100).toFixed(2)},${(100 - Math.min(1, (s.power / ftp * 100) / scale) * 100).toFixed(2)}`);
    if (!pts.length) return { powerLinePts: '', powerAreaPts: '' };
    const line = pts.join(' ');
    const area = `${pts[0].split(',')[0]},100 ${line} ${pts[pts.length - 1].split(',')[0]},100`;
    return { powerLinePts: line, powerAreaPts: area };
  }, [n, ftp, total, scale]);
  const hrPts = useMemo(() => samples
    .filter((s) => (s.hr ?? 0) > 0)
    .map((s) => `${((s.sec / total) * 100).toFixed(2)},${(100 - Math.min(1, Math.max(0, (s.hr - 50) / 150)) * 100).toFixed(2)}`)
    .join(' '), [n, total]);

  const bars = useMemo(() => segments.map((s, i) => {
    const midPct = (s.startPct + s.endPct) / 2;
    const { color } = zoneColor(midPct);
    const left = (s.startSec / total) * 100;
    const width = Math.max(0.4, (s.duration / total) * 100);
    const hTop = (Math.max(s.startPct, s.endPct) / scale) * 100;
    const low = (Math.min(s.startPct, s.endPct) / scale) * 100;
    const active = elapsedSec >= s.startSec && elapsedSec < s.endSec;
    const done = elapsedSec >= s.endSec;
    const clip = s.isRamp
      ? s.endPct > s.startPct
        ? `polygon(0 ${100 - low}%, 100% 0, 100% 100%, 0 100%)`
        : `polygon(0 0, 100% ${100 - low}%, 100% 100%, 0 100%)`
      : 'none';
    return { i, left, width, hTop, color, active, done, clip, s };
  }), [segments, total, scale, elapsedSec]);

  return (
    <div className="relative w-full h-44 sm:h-56 bg-gray-50 rounded-xl overflow-hidden border border-gray-200">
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
                opacity: done ? 0.3 : active ? 1 : 0.7,
                boxShadow: active ? `0 0 0 2px ${color}` : 'none',
              }}
            />
          </div>
        ))}
      </div>

      {/* Live power + HR overlay — same plot area as the bars.
          Power drawn Intervals-style: filled amber area + a bright
          line on top so it stays visible over the zone bars. */}
      <svg
        className="absolute inset-x-3 top-3 bottom-7 pointer-events-none z-[5]"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        {powerAreaPts && <polygon points={powerAreaPts} fill="#a855f7" opacity="0.20" />}
        {powerLinePts && (
          <polyline points={powerLinePts} fill="none" stroke="#9333ea" strokeWidth="2.5"
            strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        )}
        {hrPts && (
          <polyline points={hrPts} fill="none" stroke="#ef4444" strokeWidth="1.5"
            strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity="0.9" />
        )}
      </svg>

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
