import { useState, useRef, useEffect } from 'react';
import { Play, Pause, SkipForward, Minus, Plus, Square, Save, X, CheckCircle, ChevronRight } from 'lucide-react';
import WorkoutGraph from './WorkoutGraph';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';

const fmt = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
           : `${m}:${sec.toString().padStart(2, '0')}`;
};

// Intervals-style perceived-exertion / feel scales — hex so the
// selected chip can tint with a soft translucent ring.
const RPE_SCALE = [
  { value: 1, color: '#10b981', label: 'Very light' },
  { value: 2, color: '#34d399', label: 'Light' },
  { value: 3, color: '#4ade80', label: 'Moderate' },
  { value: 4, color: '#a3e635', label: 'Somewhat hard' },
  { value: 5, color: '#facc15', label: 'Hard' },
  { value: 6, color: '#fbbf24', label: 'Harder' },
  { value: 7, color: '#fb923c', label: 'Very hard' },
  { value: 8, color: '#f97316', label: 'Extremely hard' },
  { value: 9, color: '#ef4444', label: 'Near max' },
  { value: 10, color: '#dc2626', label: 'Maximum' },
];

const FEEL_SCALE = [
  { value: 1, emoji: '💪', label: 'Strong', color: '#8b5cf6' },
  { value: 2, emoji: '😊', label: 'Good', color: '#22c55e' },
  { value: 3, emoji: '😐', label: 'Normal', color: '#eab308' },
  { value: 4, emoji: '😕', label: 'Poor', color: '#f97316' },
  { value: 5, emoji: '😩', label: 'Weak', color: '#ef4444' },
];

const Tile = ({ label, value, unit, accent, sub, valueStyle }) => (
  <div className="bg-white border border-gray-200 rounded-xl px-3 py-3 text-center sm:shadow-sm">
    <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-gray-400 font-medium mb-0.5">{label}</div>
    <div className={`text-2xl sm:text-3xl font-bold tabular-nums ${accent || 'text-gray-900'}`} style={valueStyle}>
      {value ?? '—'}<span className="text-xs font-normal text-gray-400 ml-1">{unit}</span>
    </div>
    {sub && <div className="text-[11px] text-gray-400 tabular-nums mt-0.5">{sub}</div>}
  </div>
);

/**
 * RideScreen — the active workout view: zone-colored workout graph
 * with a moving cursor, the current segment card, hero power readout,
 * telemetry tiles and the ride controls. Light SGEN theme.
 */
const RideScreen = ({
  workout, session, sessionState, telemetry, trainerConnected,
  onEnd, onPause, onResume, onSkip, onBias,
  onSave, onExit, saving, savedResult,
}) => {
  const stopped = sessionState.stopped;
  const finished = sessionState.finished;
  const ended = stopped || finished;

  // ±1 W per press; holding the button repeats at ~3 W/s.
  const biasTimerRef = useRef(null);
  const startBias = (d) => {
    onBias(d);
    biasTimerRef.current = setInterval(() => onBias(d), 300);
  };
  const stopBias = () => {
    if (biasTimerRef.current) { clearInterval(biasTimerRef.current); biasTimerRef.current = null; }
  };
  useEffect(() => stopBias, []);

  // Rider-entered fields sent with the save payload.
  const [actName, setActName] = useState(workout.name || '');
  const [note, setNote] = useState('');
  const [rpe, setRpe] = useState(0);
  const [feel, setFeel] = useState(0);
  const running = session && sessionState.started && !sessionState.paused && !ended;
  const paused = sessionState.paused;
  const autoPaused = sessionState.autoPaused;

  const segments = workout.timeline.segments;
  const seg = sessionState.segment;
  const segIdx = sessionState.segmentIndex ?? -1;
  const nextSeg = segIdx >= 0 ? segments[segIdx + 1] : null;
  const segZone = seg ? zoneColor((seg.startPct + seg.endPct) / 2) : null;
  // elapsedFloat carries a sub-second fraction (emitted ~4 Hz) so the
  // countdown, progress bar and graph cursor all reach the segment
  // boundary at the same instant.
  const elapsedF = sessionState.elapsedFloat ?? sessionState.elapsedSec ?? 0;
  const segElapsed = seg ? elapsedF - seg.startSec : 0;
  const segProgress = seg?.duration ? Math.min(1, Math.max(0, segElapsed) / seg.duration) : 0;

  const pct = telemetry.powerWatts && workout.ftp ? Math.round((telemetry.powerWatts / workout.ftp) * 100) : null;
  const powerZone = pct != null ? zoneColor(pct) : null;

  const elapsed = sessionState.elapsedSec || 0;

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Header */}
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 px-4 py-2 sm:px-6 sm:py-3 flex items-center justify-between">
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
                {!sessionState.started ? (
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

      {/* Workout graph */}
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-4">
        <WorkoutGraph timeline={workout.timeline} elapsedSec={elapsedF} biasWatts={sessionState.biasWatts ?? 0} />

        {/* Segment progress strip */}
        {seg && (
          <div className="mt-3">
            <div className="flex items-center justify-between mb-1.5">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-gray-400 font-medium">
                  Segment {segIdx + 1} of {segments.length}
                </div>
                <div className="font-semibold truncate" style={{ color: segZone?.color }}>
                  {seg.label || (seg.isRamp ? `Ramp ${seg.startPct}→${seg.endPct}%` : `${seg.startPct}% FTP`)}
                  <span className="text-gray-400 font-normal ml-2">{sessionState.targetWatts ?? '—'} W target</span>
                </div>
              </div>
              <div className="text-right flex-shrink-0">
                <div className="text-xl sm:text-2xl font-bold tabular-nums text-gray-900">{fmt(Math.max(0, Math.ceil((sessionState.segmentRemainingSec ?? 0) - 0.001)))}</div>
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
                  {nextSeg.label || (nextSeg.isRamp ? `Ramp ${nextSeg.startPct}→${nextSeg.endPct}%` : `${nextSeg.startPct}% FTP`)}
                </span>
                <span className="text-gray-400">· {fmt(nextSeg.duration)}</span>
              </div>
            )}
          </div>
        )}
      </div>


      {/* Telemetry tiles — Power lives here in its zone color, with
          %FTP + zone as the subline (was a separate hero block). */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 sm:gap-3">
        <Tile label="Target" value={sessionState.targetWatts ?? '—'} unit="W" accent="text-primary-600"
          sub={(sessionState.biasWatts ?? 0) !== 0 ? `bias ${sessionState.biasWatts > 0 ? '+' : ''}${sessionState.biasWatts} W` : null} />
        <Tile label="Power" value={telemetry.powerWatts != null ? Math.round(telemetry.powerWatts) : null} unit="W"
          valueStyle={powerZone ? { color: powerZone.color } : undefined}
          sub={pct != null ? `${pct}% FTP${powerZone ? ` · ${powerZone.zone}` : ''}` : null} />
        <Tile label="Avg Power" value={telemetry.avgPowerWatts} unit="W" />
        <Tile label="Heart Rate" value={telemetry.heartRate} unit="bpm" accent="text-red-600" />
        <Tile label="Avg Heart Rate" value={telemetry.avgHeartRate} unit="bpm" />
        <Tile label="Cadence" value={telemetry.cadenceRpm != null ? Math.round(telemetry.cadenceRpm) : null} unit="rpm" />
        <Tile label="Avg Cadence" value={telemetry.avgCadenceRpm} unit="rpm" />
        <Tile label="Speed" value={telemetry.speedKmh != null ? Math.round(telemetry.speedKmh * 10) / 10 : null} unit="km/h" />
      </div>

      {/* Controls — hidden pre-start: pedaling auto-starts the ride,
          so there's nothing to press until the clock is running. */}
      {(running || paused || ended || !trainerConnected) && (
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-4">
        {!trainerConnected && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 text-amber-800 text-sm text-center">
            No trainer connected — preview only. Go back and connect a trainer to ride.
          </div>
        )}

        {(running || paused) && (
          <div className="flex items-center justify-center gap-2 sm:gap-3">
            <button
              onPointerDown={() => startBias(-1)}
              onPointerUp={stopBias}
              onPointerLeave={stopBias}
              onPointerCancel={stopBias}
              className="flex flex-col items-center px-3 py-1.5 sm:px-4 sm:py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl transition select-none"
              title="-1 W (hold to repeat)"
            >
              <Minus size={20} /><span className="text-[10px] font-medium mt-0.5">1 W</span>
            </button>
            {running ? (
              <button onClick={onPause} className="p-3 sm:p-4 bg-amber-500 hover:bg-amber-400 text-white rounded-2xl transition shadow-sm" title="Pause">
                <Pause size={28} />
              </button>
            ) : (
              <button onClick={onResume} className="p-3 sm:p-4 bg-green-600 hover:bg-green-500 text-white rounded-2xl transition shadow-sm" title="Resume">
                <Play size={28} />
              </button>
            )}
            <button
              onPointerDown={() => startBias(1)}
              onPointerUp={stopBias}
              onPointerLeave={stopBias}
              onPointerCancel={stopBias}
              className="flex flex-col items-center px-3 py-1.5 sm:px-4 sm:py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl transition select-none"
              title="+1 W (hold to repeat)"
            >
              <Plus size={20} /><span className="text-[10px] font-medium mt-0.5">1 W</span>
            </button>
            <button onClick={onSkip} className="p-2.5 sm:p-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl transition" title="Skip segment">
              <SkipForward size={22} />
            </button>
            <button onClick={onEnd} className="p-2.5 sm:p-3 bg-red-100 hover:bg-red-200 text-red-600 rounded-xl transition" title="End ride">
              <Square size={22} />
            </button>
          </div>
        )}

        {ended && (
          <div className="space-y-3">
            {/* Status pill — compact, tinted by outcome */}
            <div className="flex justify-center">
              <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm ${
                finished ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-700'
              }`}>
                <CheckCircle size={15} className={finished ? 'text-green-600' : 'text-gray-500'} />
                <span className="font-semibold">{finished ? 'Workout complete' : 'Workout stopped'}</span>
                <span className="text-xs opacity-70 tabular-nums">
                  {fmt(elapsed)} riding
                  {telemetry.avgPowerWatts ? ` · avg ${telemetry.avgPowerWatts} W` : ''}
                  {telemetry.avgHeartRate ? ` · avg ${telemetry.avgHeartRate} bpm` : ''}
                </span>
              </div>
            </div>
            {savedResult?.error ? (
              <div className="bg-red-50 border border-red-200 rounded-lg p-2 text-red-700 text-sm">{savedResult.error}</div>
            ) : savedResult ? (
              <div className="bg-green-50 border border-green-200 rounded-lg p-2 text-green-700 text-sm text-center">
                Saved{savedResult.uploaded ? ' and uploaded to Intervals.icu' : ''}
              </div>
            ) : (
              /* Save form — the rider's own notes, not the workout's
                 description. RPE 1–10 + Feel 1–5 like Intervals. */
              <div className="space-y-3 text-left border-t border-gray-100 pt-3">
                <div className="grid sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={actName}
                    onChange={(e) => setActName(e.target.value)}
                    placeholder="Activity name"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                  />
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="How did it feel? Add a description…"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] uppercase tracking-wider font-medium text-gray-400 mb-1 flex items-baseline gap-1.5">
                      RPE
                      {rpe > 0 && (
                        <span className="normal-case tracking-normal text-[11px] font-semibold"
                          style={{ color: RPE_SCALE[rpe - 1].color }}>
                          {rpe} — {RPE_SCALE[rpe - 1].label}
                        </span>
                      )}
                    </label>
                    <div className="grid grid-cols-10 gap-1">
                      {RPE_SCALE.map(({ value, color, label }) => {
                        const sel = rpe === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setRpe(sel ? 0 : value)}
                            className={`h-8 rounded-lg text-xs font-semibold transition-all touch-manipulation ${
                              sel ? 'text-white shadow-sm scale-105' : 'bg-gray-100 text-gray-500 hover:bg-gray-200 hover:text-gray-700'
                            }`}
                            style={sel ? { backgroundColor: color, boxShadow: `0 0 0 3px ${color}44` } : undefined}
                            title={label}
                          >
                            {value}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-wider font-medium text-gray-400 mb-1 flex items-baseline gap-1.5">
                      Feel
                      {feel > 0 && (
                        <span className="normal-case tracking-normal text-[11px] font-semibold"
                          style={{ color: FEEL_SCALE[feel - 1].color }}>
                          {FEEL_SCALE[feel - 1].label}
                        </span>
                      )}
                    </label>
                    <div className="flex gap-1.5">
                      {FEEL_SCALE.map(({ value, emoji, label, color }) => {
                        const sel = feel === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setFeel(sel ? 0 : value)}
                            className={`flex-1 py-1.5 rounded-lg flex flex-col items-center gap-0.5 transition-all touch-manipulation ${
                              sel ? '' : 'bg-gray-100 hover:bg-gray-200'
                            }`}
                            style={sel ? { backgroundColor: `${color}1a`, boxShadow: `inset 0 0 0 1.5px ${color}` } : undefined}
                            title={label}
                          >
                            <span className="text-base leading-none">{emoji}</span>
                            <span className="text-[10px] font-medium leading-none"
                              style={{ color: sel ? color : '#6b7280' }}>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={onExit}
                className="px-3 sm:px-4 py-2 border border-gray-300 rounded-lg text-gray-700 bg-white hover:bg-gray-100 transition-colors font-medium text-xs sm:text-sm"
              >
                Cancel
              </button>
              <button
                onClick={() => onSave({ name: actName.trim() || workout.name, description: note, rpe: rpe || null, feel: feel || null })}
                disabled={saving || savedResult}
                className="px-3 sm:px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-semibold flex items-center gap-1.5 disabled:opacity-50 text-xs sm:text-sm"
              >
                <Save size={14} /> {saving ? 'Saving…' : 'Save & Upload'}
              </button>
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
};

export default RideScreen;
