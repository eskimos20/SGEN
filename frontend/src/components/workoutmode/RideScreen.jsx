import { useState, useRef, useEffect } from 'react';
import { Play, Pause, SkipForward, Minus, Plus, Square, Save, X, CheckCircle, ChevronRight, Heart, Zap, RotateCw, Gauge } from 'lucide-react';
import WorkoutGraph from './WorkoutGraph';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';

const fmt = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
           : `${m}:${sec.toString().padStart(2, '0')}`;
};

const Tile = ({ label, value, unit, accent, sub, valueStyle, compact }) => (
  <div className={`bg-white border border-gray-200 text-center sm:shadow-sm ${compact ? 'rounded-none px-2 py-1.5 flex flex-col justify-center' : 'rounded-xl px-3 py-3'}`}>
    <div className={`uppercase tracking-wider text-gray-400 font-medium ${compact ? 'text-[9px]' : 'text-[10px] sm:text-[11px] mb-0.5'}`}>{label}</div>
    <div className={`${compact ? 'text-xl' : 'text-2xl sm:text-3xl'} font-bold tabular-nums ${accent || 'text-gray-900'}`} style={valueStyle}>
      {value ?? '—'}<span className="text-xs font-normal text-gray-400 ml-1">{unit}</span>
    </div>
    {sub && <div className={`${compact ? 'text-[10px]' : 'text-[11px]'} text-gray-400 tabular-nums mt-0.5`}>{sub}</div>}
  </div>
);

/** TrainingPeaks-style hero metric — huge current value with the
 *  ride avg/max as a small line beneath. Immersive mode only. */
const HeroTile = ({ icon: Icon, label, value, unit, avg, max, accent, valueStyle, big }) => (
  <div className="bg-white border border-gray-200 text-center px-2 py-1.5 flex flex-col justify-center">
    <div className="text-[10px] uppercase tracking-wider text-gray-400 font-medium flex items-center justify-center gap-1">
      <Icon size={11} className={accent || 'text-gray-400'} /> {label}
    </div>
    <div className={`${big ? 'text-4xl landscape:text-5xl' : 'text-3xl landscape:text-4xl'} font-bold tabular-nums ${accent || 'text-gray-900'}`} style={valueStyle}>
      {value ?? '—'}<span className="text-sm font-normal text-gray-400 ml-0.5">{unit}</span>
    </div>
    <div className="text-[10px] text-gray-400 tabular-nums">
      {avg ?? '—'} / {max ?? '—'}<span className="ml-1">avg/max</span>
    </div>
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
  immersive = false,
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

  const segLabel = (s) => s.label || (s.isRamp ? `Ramp ${s.startPct}→${s.endPct}%` : `${s.startPct}% FTP`);
  // Effective watts for a step — ±bias (Click/on-screen buttons)
  // raises the target of everything not yet ridden, same rule the
  // graph bars use.
  const segWatts = (s, i) => {
    const bias = i != null && i < segIdx ? 0 : (sessionState.biasWatts ?? 0);
    return Math.round(((s.startPct + s.endPct) / 2) * (workout.ftp || 200) / 100) + bias;
  };

  return (
    <div
      className={immersive ? 'h-full flex flex-col gap-1.5 p-1' : 'space-y-3 sm:space-y-4'}
      style={immersive ? {
        // Edge-to-edge: minimal margins; Android gesture nav still
        // sits on the screen edge in landscape — keep clear of it.
        paddingLeft: 'max(0.25rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.25rem, env(safe-area-inset-right))',
      } : undefined}
    >
      {/* Header — hidden in immersive mode: elapsed + ride status
          float as a chip over the graph instead, so the bars keep
          maximum height (critical in landscape). */}
      {!immersive && (
      <div className={`bg-white rounded-xl sm:shadow-sm border border-gray-200 flex items-center justify-between flex-shrink-0 ${immersive ? 'px-3 py-1.5' : 'px-4 py-2 sm:px-6 sm:py-3'}`}>
        <div className="min-w-0">
          <h2 className={`${immersive ? 'text-sm' : 'text-base sm:text-lg'} font-semibold text-gray-900 truncate`}>{workout.name}</h2>
          <div className={`${immersive ? 'text-[11px]' : 'text-xs sm:text-sm'} text-gray-500`}>
            FTP {workout.ftp} W · {fmt(workout.timeline.totalSec)} · {segments.length} segments
          </div>
        </div>
        <div className="flex items-center gap-3">
          {session && !finished && (
            <div className="text-right">
              <div className={`${immersive ? 'text-lg' : 'text-xl sm:text-2xl'} font-bold tabular-nums text-gray-900`}>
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
      )}

      {/* Immersive hero row — TrainingPeaks-style: three big metrics
          (HR / POWER / CAD) with ride avg/max underneath, plus the
          current-interval card on the right in landscape. */}
      {immersive && (
        <div className="flex flex-col landscape:flex-row gap-1.5 landscape:gap-2 flex-shrink-0">
          <div className="grid grid-cols-3 gap-1.5 landscape:gap-2 flex-1">
            <HeroTile icon={Heart} label="Heart Rate" value={telemetry.heartRate} unit="bpm" accent="text-red-600"
              avg={telemetry.avgHeartRate} max={telemetry.maxHeartRate} />
            <HeroTile icon={Zap} label="Power" value={telemetry.powerWatts != null ? Math.round(telemetry.powerWatts) : null} unit="W" big
              valueStyle={powerZone ? { color: powerZone.color } : undefined}
              avg={telemetry.avgPowerWatts} max={telemetry.maxPowerWatts} />
            <HeroTile icon={RotateCw} label="Cadence" value={telemetry.cadenceRpm != null ? Math.round(telemetry.cadenceRpm) : null} unit="rpm"
              avg={telemetry.avgCadenceRpm} max={telemetry.maxCadenceRpm} />
          </div>
          {/* Current-interval card — a side column in landscape, a
              full-width strip under the heroes in portrait. */}
          <div className="flex flex-col justify-center bg-white border border-gray-200 px-3 py-1.5 shadow-sm gap-0.5 landscape:w-60">
            <div className="flex items-center justify-between">
              <span className="text-[9px] uppercase tracking-wider text-gray-400 font-medium">Current Interval</span>
              <span className="text-xs font-semibold" style={{ color: segZone?.color || '#3b82f6' }}>
                {seg ? `${fmt(seg.duration)} @ ${segWatts(seg, segIdx)}w` : '—'}
              </span>
            </div>
            <div className="text-sm font-semibold text-gray-900 leading-tight">
              {seg ? segLabel(seg) : 'Waiting to start'}
              <span className="text-gray-400 font-normal ml-1.5 text-xs">
                Target {sessionState.targetWatts ?? '—'} W{(sessionState.biasWatts ?? 0) !== 0 ? ` (${sessionState.biasWatts > 0 ? '+' : ''}${sessionState.biasWatts})` : ''}
              </span>
            </div>
            <div className="flex justify-between text-[11px] text-gray-500 tabular-nums">
              <span>{fmt(Math.max(0, segElapsed))} elapsed</span>
              <span>{fmt(Math.max(0, sessionState.segmentRemainingSec ?? 0))} left</span>
            </div>
            <div className="flex justify-between text-[11px] text-gray-500 tabular-nums border-t border-gray-100 pt-0.5">
              <span className="flex items-center gap-0.5"><Heart size={10} className="text-red-500" /> {telemetry.avgHeartRate ?? '—'}</span>
              <span className="flex items-center gap-0.5"><Zap size={10} className="text-yellow-500" /> {telemetry.avgPowerWatts ?? '—'}w</span>
              <span className="flex items-center gap-0.5"><RotateCw size={10} /> {telemetry.avgCadenceRpm ?? '—'}</span>
              <span className="flex items-center gap-0.5"><Gauge size={10} /> {telemetry.speedKmh != null ? Math.round(telemetry.speedKmh * 10) / 10 : '—'}</span>
            </div>
          </div>
        </div>
      )}

      {/* Landscape row: workout segment list + graph side by side.
          `contents` keeps the wrapper transparent in portrait and in
          the normal (non-immersive) layout. */}
      <div className={immersive
        ? 'contents landscape:flex landscape:flex-1 landscape:min-h-0 landscape:gap-2'
        : 'contents'}>
      {/* Segment list — landscape only, TrainingPeaks-style step
          column with the live step highlighted. */}
      {immersive && (
        <aside className="hidden landscape:flex w-36 flex-col bg-white border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-2 py-1.5 text-[9px] uppercase tracking-wider text-gray-400 font-medium border-b border-gray-100 flex justify-between flex-shrink-0">
            <span>Workout</span>
            <span className="tabular-nums">{segIdx >= 0 ? `${segIdx + 1}/` : ''}{segments.length}</span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {segments.map((s, i) => {
              const mid = (s.startPct + s.endPct) / 2;
              const { color } = zoneColor(mid);
              const done = i < segIdx;
              const active = i === segIdx;
              return (
                <div
                  key={i}
                  className={`flex items-center gap-1 px-1.5 py-1 border-l-[3px] text-[10px] ${
                    active ? 'bg-gray-50 font-semibold' : done ? 'opacity-40' : ''
                  }`}
                  style={{ borderLeftColor: color }}
                >
                  <span className="tabular-nums text-gray-400 w-7 flex-shrink-0">{fmt(s.duration)}</span>
                  <span className="truncate flex-1" style={{ color: active || !done ? color : '#9ca3af' }}>{segLabel(s)}</span>
                  <span className="tabular-nums text-gray-500 flex-shrink-0">{segWatts(s, i)}w</span>
                </div>
              );
            })}
          </div>
          <div className="px-2 py-1 border-t border-gray-100 text-[9px] text-gray-400 tabular-nums flex justify-between flex-shrink-0">
            <span>Remaining</span>
            <span>{fmt(Math.max(0, (workout.timeline.totalSec || 0) - elapsedF))}</span>
          </div>
        </aside>
      )}

      {/* Workout graph — portrait gets a fixed share of the height so
          it can't swallow the tiles; landscape it fills the column. */}
      <div className={`bg-white sm:shadow-sm border border-gray-200 relative overflow-hidden ${immersive ? 'rounded-none flex-1 min-h-0 landscape:flex-1 landscape:min-w-0 flex flex-col p-2' : 'rounded-xl p-3 sm:p-4'}`}>
        <div className={immersive ? 'flex-1 min-h-0' : undefined}>
          <WorkoutGraph timeline={workout.timeline} elapsedSec={elapsedF} biasWatts={sessionState.biasWatts ?? 0} fill={immersive} />
        </div>

        {/* Segment-change flash — keyed on the segment index so it
            remounts (and re-fires its pulse animation) on every
            transition, tinted with the incoming segment's zone color. */}
        {sessionState.started && segIdx >= 0 && (
          <div
            key={`flash-${segIdx}`}
            className="absolute inset-0 pointer-events-none z-10"
            style={{ backgroundColor: segZone?.color || '#3b82f6', animation: 'seg-flash 1.4s ease-out forwards' }}
          />
        )}

        {/* Immersive: elapsed + status chip floats over the graph's
            top-left; the small X exits the ride — they replace the
            hidden header card. */}
        {immersive && session && !finished && (
          <div className="absolute top-2 left-2 z-20 flex items-center bg-white/85 backdrop-blur-sm border border-gray-200 rounded-lg px-2.5 py-1 shadow-sm pointer-events-none">
            <div className="text-lg font-bold tabular-nums text-gray-900 leading-tight">
              {!sessionState.started ? (
                <span className="text-xs font-semibold text-red-600 animate-pulse">Start Pedaling – </span>
              ) : (paused || autoPaused) && (
                <span className="text-xs font-semibold text-red-600 animate-pulse">Paused – </span>
              )}
              {fmt(elapsed)}
            </div>
          </div>
        )}
        {immersive && (
          <button
            onClick={onExit}
            className="absolute top-2 right-2 z-20 p-1.5 bg-white/85 backdrop-blur-sm border border-gray-200 rounded-lg text-gray-500 hover:text-gray-900 shadow-sm"
            title="Exit ride"
          >
            <X size={16} />
          </button>
        )}

        {/* Segment progress strip */}
        {seg && (
          <div className={`${immersive ? 'mt-2' : 'mt-3'} flex-shrink-0`}>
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
                  {nextSeg.label || (nextSeg.isRamp ? `Ramp ${nextSeg.startPct}→${nextSeg.endPct}%` : `${nextSeg.startPct}% FTP`)}
                </span>
                <span className="text-gray-400">· {fmt(nextSeg.duration)}</span>
              </div>
            )}
          </div>
        )}
      </div>
      </div>

      {/* Tiles + controls stay as column items — `contents` keeps
          this wrapper transparent in every layout. */}
      <div className="contents">

      {/* Telemetry tiles — Power lives here in its zone color, with
          %FTP + zone as the subline (was a separate hero block).
          Hidden in immersive: the hero row + interval card carry the
          same data, so the tiles would be duplicates. */}
      <div className={immersive
        ? 'hidden'
        : 'grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 landscape:grid-cols-8 gap-2 sm:gap-3'}>
        <Tile compact={immersive} label="Target" value={sessionState.targetWatts ?? '—'} unit="W" accent="text-primary-600"
          sub={(sessionState.biasWatts ?? 0) !== 0 ? `bias ${sessionState.biasWatts > 0 ? '+' : ''}${sessionState.biasWatts} W` : null} />
        <Tile compact={immersive} label="Power" value={telemetry.powerWatts != null ? Math.round(telemetry.powerWatts) : null} unit="W"
          valueStyle={powerZone ? { color: powerZone.color } : undefined}
          sub={pct != null ? `${pct}% FTP${powerZone ? ` · ${powerZone.zone}` : ''}` : null} />
        <Tile compact={immersive} label="Avg Power" value={telemetry.avgPowerWatts} unit="W" />
        <Tile compact={immersive} label="Heart Rate" value={telemetry.heartRate} unit="bpm" accent="text-red-600" />
        <Tile compact={immersive} label="Avg Heart Rate" value={telemetry.avgHeartRate} unit="bpm" />
        <Tile compact={immersive} label="Cadence" value={telemetry.cadenceRpm != null ? Math.round(telemetry.cadenceRpm) : null} unit="rpm" />
        <Tile compact={immersive} label="Avg Cadence" value={telemetry.avgCadenceRpm} unit="rpm" />
        <Tile compact={immersive} label="Speed" value={telemetry.speedKmh != null ? Math.round(telemetry.speedKmh * 10) / 10 : null} unit="km/h" />
      </div>

      {/* Controls — always pinned at the bottom while a session
          exists (pre-start included), plus the preview banner and the
          end-of-ride save form. */}
      {(session || ended || !trainerConnected) && (
      <div className={`bg-white sm:shadow-sm border border-gray-200 flex-shrink-0 ${immersive ? 'rounded-none p-1.5' : 'rounded-xl p-3 sm:p-4'}`}>
        {!trainerConnected && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 text-amber-800 text-sm text-center">
            No trainer connected — preview only. Go back and connect a trainer to ride.
          </div>
        )}

        {session && !ended && (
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
            {(paused || autoPaused) ? (
              <button onClick={onResume} className="p-3 sm:p-4 bg-green-600 hover:bg-green-500 text-white rounded-2xl transition shadow-sm" title="Resume">
                <Play size={28} />
              </button>
            ) : (
              <button onClick={onPause} className="p-3 sm:p-4 bg-amber-500 hover:bg-amber-400 text-white rounded-2xl transition shadow-sm" title="Pause">
                <Pause size={28} />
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
          <div className={`border rounded-xl p-3 space-y-2 ${finished ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
            <div className="flex items-center justify-center gap-2 text-sm flex-wrap">
              <CheckCircle size={15} className={finished ? 'text-green-600' : 'text-gray-500'} />
              <span className="font-semibold text-gray-900">{finished ? 'Workout complete' : 'Workout stopped'}</span>
              <span className="text-xs text-gray-500">
                {fmt(elapsed)} riding
                {telemetry.avgPowerWatts ? ` · avg ${telemetry.avgPowerWatts} W` : ''}
                {telemetry.avgHeartRate ? ` · avg ${telemetry.avgHeartRate} bpm` : ''}
              </span>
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
              <div className="space-y-2 text-left">
                <div className="grid sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={actName}
                    onChange={(e) => setActName(e.target.value)}
                    placeholder="Activity name"
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                  />
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="How did it feel? Add a description…"
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                  />
                </div>
                <div className="grid sm:grid-cols-[3fr_2fr] gap-2">
                  <div>
                    <label className="text-[10px] font-medium text-gray-600 mb-0.5 block">RPE</label>
                    <div className="grid grid-cols-10 gap-1">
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
                          className={`h-6 rounded text-[10px] font-bold transition-all touch-manipulation ${
                            rpe === value
                              ? `${bg} text-white ring-2 ${ring} shadow-sm`
                              : `${bg} text-white opacity-50 hover:opacity-75`
                          }`}
                          title={label}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-medium text-gray-600 mb-0.5 block">Feel</label>
                    <div className="flex gap-1">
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
                          className={`flex-1 h-6 rounded flex items-center justify-center gap-0.5 transition-all touch-manipulation ${
                            feel === value
                              ? `${bg} text-white ring-1 ${ring} shadow-sm`
                              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                          }`}
                          title={label}
                        >
                          <span className="text-xs leading-none">{emoji}</span>
                          <span className={`text-[9px] font-medium leading-none ${feel === value ? 'text-white/90' : 'text-gray-500'}`}>{label}</span>
                        </button>
                      ))}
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
    </div>
  );
};

export default RideScreen;
