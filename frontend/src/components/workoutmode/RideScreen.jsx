import { useState, useRef, useEffect } from 'react';
import { Play, Pause, SkipForward, Minus, Plus, Square, Save, X, CheckCircle, ChevronRight } from 'lucide-react';
import WorkoutGraph from './WorkoutGraph';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';

const fmt = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
           : `${m}:${sec.toString().padStart(2, '0')}`;
};

const Tile = ({ label, value, unit, accent, sub }) => (
  <div className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-center sm:shadow-sm">
    <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-gray-400 font-medium mb-0.5">{label}</div>
    <div className={`text-xl sm:text-2xl font-bold tabular-nums ${accent || 'text-gray-900'}`}>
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
  onStart, onEnd, onPause, onResume, onResumeRide, onSkip, onBias,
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
              <div className="text-xl sm:text-2xl font-bold tabular-nums text-gray-900">{fmt(elapsed)}</div>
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
        <WorkoutGraph timeline={workout.timeline} elapsedSec={elapsedF} />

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

      {/* Hero power readout — clamps to viewport height so the whole
          ride screen fits without scrolling on smaller displays. */}
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-5">
        <div className="text-center">
          <div className="text-[10px] uppercase tracking-[0.2em] text-gray-400 font-medium mb-1">Power</div>
          <div
            className="text-[clamp(3.25rem,13vh,6rem)] font-bold tabular-nums leading-none transition-colors duration-300"
            style={{ color: powerZone?.color || '#111827' }}
          >
            {telemetry.powerWatts ?? '—'}
          </div>
          <div className="mt-1.5 flex items-center justify-center gap-3 text-sm text-gray-500">
            <span>watts</span>
            {pct != null && <span className="tabular-nums">{pct}% FTP</span>}
            {powerZone && (
              <span
                className="px-2 py-0.5 rounded-full text-xs font-semibold text-white"
                style={{ backgroundColor: powerZone.color }}
              >
                {powerZone.zone}
              </span>
            )}
            {(sessionState.biasWatts ?? 0) !== 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-700 tabular-nums">
                bias {sessionState.biasWatts > 0 ? '+' : ''}{sessionState.biasWatts} W
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Auto-pause banner */}
      {autoPaused && !ended && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-center text-sm font-medium text-blue-700">
          {elapsed === 0 ? 'Start pedaling to begin the workout' : 'Paused — pedal to continue'}
        </div>
      )}

      {/* Telemetry tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
        <Tile label="Target" value={sessionState.targetWatts ?? '—'} unit="W" accent="text-primary-600" />
        <Tile label="Avg Power" value={telemetry.avgPowerWatts} unit="W" />
        <Tile label="Speed" value={telemetry.speedKmh != null ? Math.round(telemetry.speedKmh * 10) / 10 : null} unit="km/h" />
        <Tile label="Cadence" value={telemetry.cadenceRpm != null ? Math.round(telemetry.cadenceRpm) : null} unit="rpm" />
        <Tile label="Heart Rate" value={telemetry.heartRate} unit="bpm" accent="text-red-600" />
        <Tile label="Avg HR" value={telemetry.avgHeartRate} unit="bpm" />
      </div>

      {/* Controls */}
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-4">
        {!trainerConnected && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 text-amber-800 text-sm text-center">
            No trainer connected — preview only. Go back and connect a trainer to ride.
          </div>
        )}

        {!session || (!running && !paused && !ended) ? (
          <button
            onClick={onStart}
            disabled={!session || !trainerConnected}
            className="w-full py-3 bg-green-600 hover:bg-green-500 disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-2xl text-lg font-bold flex items-center justify-center gap-3 transition shadow-sm"
          >
            <Play size={24} /> Start Workout
          </button>
        ) : null}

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
          <div className="space-y-4">
            <div className={`border rounded-xl p-5 text-center ${finished ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
              <CheckCircle size={36} className={`${finished ? 'text-green-600' : 'text-gray-500'} mx-auto mb-2`} />
              <div className="font-semibold text-gray-900 text-lg">
                {finished ? 'Workout complete' : 'Workout stopped'}
              </div>
              <div className="text-sm text-gray-500 mt-1">
                {fmt(elapsed)} riding time
                {telemetry.avgPowerWatts ? ` · avg ${telemetry.avgPowerWatts} W` : ''}
                {telemetry.avgHeartRate ? ` · avg ${telemetry.avgHeartRate} bpm` : ''}
              </div>
            </div>
            {savedResult?.error ? (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-700 text-sm">{savedResult.error}</div>
            ) : savedResult ? (
              <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-green-700 text-sm text-center">
                Saved{savedResult.uploaded ? ' and uploaded to Intervals.icu' : ''}
              </div>
            ) : (
              /* Save form — the rider's own notes, not the workout's
                 description. RPE 1–10 + Feel 1–5 like Intervals. */
              <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3 text-left">
                <input
                  type="text"
                  value={actName}
                  onChange={(e) => setActName(e.target.value)}
                  placeholder="Activity name"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                />
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="How did it feel? Add a description for the activity…"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 resize-none"
                />
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-gray-600 mb-1.5 block">RPE (Rate of Perceived Exertion)</label>
                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-1">
                      {[
                        { value: 1, bg: 'bg-emerald-500', ring: 'ring-emerald-300', label: 'Very light - Barely any effort' },
                        { value: 2, bg: 'bg-emerald-400', ring: 'ring-emerald-200', label: 'Light - Easy breathing' },
                        { value: 3, bg: 'bg-green-400', ring: 'ring-green-200', label: 'Moderate - Comfortable pace' },
                        { value: 4, bg: 'bg-lime-400', ring: 'ring-lime-200', label: 'Somewhat hard - Slightly challenging' },
                        { value: 5, bg: 'bg-yellow-400', ring: 'ring-yellow-200', label: 'Hard - Difficult to maintain' },
                        { value: 6, bg: 'bg-amber-400', ring: 'ring-amber-200', label: 'Harder - Heavy breathing' },
                        { value: 7, bg: 'bg-orange-400', ring: 'ring-orange-200', label: 'Very hard - Very challenging' },
                        { value: 8, bg: 'bg-orange-500', ring: 'ring-orange-300', label: 'Extremely hard - Struggling' },
                        { value: 9, bg: 'bg-red-500', ring: 'ring-red-300', label: 'Near max - Almost all out' },
                        { value: 10, bg: 'bg-red-600', ring: 'ring-red-300', label: 'Maximum effort - All out' },
                      ].map(({ value, bg, ring, label }) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setRpe(value === rpe ? 0 : value)}
                          className={`py-1.5 rounded-lg text-xs font-bold transition-all touch-manipulation ${
                            rpe === value
                              ? `${bg} text-white ring-2 ${ring} scale-110 shadow-sm`
                              : `${bg} text-white opacity-60 hover:opacity-80`
                          }`}
                          title={label}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-600 mb-1.5 block">How did you feel?</label>
                    <div className="flex gap-1.5">
                      {[
                        { value: 1, emoji: '💪', label: 'Strong', bg: 'bg-purple-500', ring: 'ring-purple-300' },
                        { value: 2, emoji: '😊', label: 'Good', bg: 'bg-green-500', ring: 'ring-green-300' },
                        { value: 3, emoji: '😐', label: 'Normal', bg: 'bg-yellow-500', ring: 'ring-yellow-300' },
                        { value: 4, emoji: '😕', label: 'Poor', bg: 'bg-orange-500', ring: 'ring-orange-300' },
                        { value: 5, emoji: '😩', label: 'Weak', bg: 'bg-red-500', ring: 'ring-red-300' },
                      ].map(({ value, emoji, label, bg, ring }) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setFeel(value === feel ? 0 : value)}
                          className={`flex-1 py-2 rounded-lg flex flex-col items-center gap-0.5 transition-all touch-manipulation ${
                            feel === value
                              ? `${bg} text-white ring-2 ${ring} scale-[1.03] shadow-sm`
                              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                          }`}
                          title={label}
                        >
                          <span className="text-base">{emoji}</span>
                          <span className={`text-[10px] font-medium ${feel === value ? 'text-white/90' : 'text-gray-500'}`}>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
            <div className="flex gap-3">
              {stopped && (
                <button
                  onClick={onResumeRide}
                  className="flex-1 py-3 bg-green-600 hover:bg-green-500 text-white rounded-xl font-semibold flex items-center justify-center gap-2 transition"
                >
                  <Play size={18} /> Resume
                </button>
              )}
              <button
                onClick={() => onSave({ name: actName.trim() || workout.name, description: note, rpe: rpe || null, feel: feel || null })}
                disabled={saving || savedResult}
                className="flex-1 py-3 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-xl font-semibold flex items-center justify-center gap-2 transition"
              >
                <Save size={18} /> {saving ? 'Saving…' : 'Save & Upload'}
              </button>
              <button onClick={onExit} className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-semibold transition">
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default RideScreen;
