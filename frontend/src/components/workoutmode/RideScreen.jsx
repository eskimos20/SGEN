import { Play, Pause, SkipForward, Minus, Plus, Square, Save, X, CheckCircle } from 'lucide-react';
import WorkoutGraph from './WorkoutGraph';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';

const fmt = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
           : `${m}:${sec.toString().padStart(2, '0')}`;
};

const Tile = ({ label, value, unit, accent }) => (
  <div className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-3 text-center">
    <div className="text-[11px] uppercase tracking-wider text-gray-500 mb-1">{label}</div>
    <div className={`text-3xl sm:text-4xl font-bold tabular-nums ${accent || ''}`}>
      {value ?? '—'}<span className="text-sm font-normal text-gray-500 ml-1">{unit}</span>
    </div>
  </div>
);

/**
 * RideScreen — the active workout view: zone-colored graph with
 * cursor, telemetry tiles, segment info, controls.
 */
const RideScreen = ({
  workout, session, sessionState, telemetry, trainerConnected,
  onStart, onEnd, onPause, onResume, onSkip, onBias,
  onSave, onExit, saving, savedResult,
}) => {
  const running = session && !sessionState.paused && !sessionState.finished;
  const paused = sessionState.paused;
  const finished = sessionState.finished;

  const seg = sessionState.segment;
  const segZone = seg ? zoneColor((seg.startPct + seg.endPct) / 2) : null;

  const pct = telemetry.powerWatts && workout.ftp ? Math.round((telemetry.powerWatts / workout.ftp) * 100) : null;
  const powerZone = pct != null ? zoneColor(pct) : null;

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 flex flex-col min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-bold">{workout.name}</h1>
          <div className="text-xs text-gray-500">FTP {workout.ftp} W · {fmt(workout.timeline.totalSec)} total</div>
        </div>
        <button onClick={onExit} className="text-gray-500 hover:text-white"><X size={22} /></button>
      </div>

      {/* Graph */}
      <WorkoutGraph timeline={workout.timeline} elapsedSec={sessionState.elapsedSec || 0} />

      {/* Current segment bar */}
      {seg && (
        <div className="mt-3 bg-gray-900 border border-gray-800 rounded-xl px-5 py-3 flex items-center justify-between">
          <div>
            <div className="text-xs text-gray-500">Segment {(sessionState.segmentIndex ?? 0) + 1} of {workout.timeline.segments.length}</div>
            <div className="font-semibold" style={{ color: segZone?.color }}>
              {seg.label || (seg.isRamp ? `Ramp ${seg.startPct}→${seg.endPct}%` : `${seg.startPct}% FTP`)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold tabular-nums">{fmt(sessionState.segmentRemainingSec || 0)}</div>
            <div className="text-xs text-gray-500">left in segment</div>
          </div>
        </div>
      )}

      {/* Telemetry tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
        <Tile label="Power" value={telemetry.powerWatts} unit="W" accent={powerZone ? '' : ''} />
        <Tile label="Target" value={sessionState.targetWatts ?? '—'} unit="W" accent="text-blue-400" />
        <Tile label="Cadence" value={telemetry.cadenceRpm} unit="rpm" />
        <Tile label="Heart Rate" value={telemetry.heartRate} unit="bpm" accent="text-red-400" />
      </div>

      {/* Big power readout */}
      <div className="mt-4 bg-gray-900 border border-gray-800 rounded-2xl px-6 py-6 text-center">
        <div
          className="text-7xl sm:text-8xl font-bold tabular-nums transition-colors"
          style={{ color: powerZone?.color || '#fff' }}
        >
          {telemetry.powerWatts ?? '—'}
        </div>
        <div className="text-gray-500 mt-1">
          watts {pct != null && `· ${pct}% FTP`}
          {powerZone && <span className="ml-2 font-semibold" style={{ color: powerZone.color }}>{powerZone.zone}</span>}
        </div>
      </div>

      {/* Elapsed / bias */}
      <div className="flex items-center justify-between mt-4 text-sm text-gray-400">
        <span>Elapsed <span className="text-white font-semibold tabular-nums">{fmt(sessionState.elapsedSec || 0)}</span></span>
        <span>Bias <span className={`font-semibold tabular-nums ${sessionState.biasWatts ? 'text-blue-400' : ''}`}>
          {sessionState.biasWatts > 0 ? '+' : ''}{sessionState.biasWatts || 0} W
        </span></span>
        <span>Remaining <span className="text-white font-semibold tabular-nums">{fmt((sessionState.totalSec || 0) - (sessionState.elapsedSec || 0))}</span></span>
      </div>

      {/* Controls */}
      <div className="mt-auto pt-6 pb-4">
        {!trainerConnected && (
          <div className="bg-yellow-900/30 border border-yellow-800 rounded-lg px-4 py-2 mb-4 text-yellow-300 text-sm text-center">
            No trainer connected — the graph is a preview. Connect a trainer to ride.
          </div>
        )}

        {!running && !paused && !finished && (
          <button
            onClick={onStart}
            disabled={!session || !trainerConnected}
            className="w-full py-4 bg-green-600 hover:bg-green-500 disabled:bg-gray-800 disabled:text-gray-600 rounded-2xl text-xl font-bold flex items-center justify-center gap-3 transition"
          >
            <Play size={24} /> Start Workout
          </button>
        )}

        {(running || paused) && (
          <div className="flex items-center justify-center gap-3">
            <button onClick={() => onBias(-5)} className="p-3 bg-gray-800 hover:bg-gray-700 rounded-xl" title="-5 W"><Minus size={20} /></button>
            {running ? (
              <button onClick={onPause} className="p-4 bg-yellow-600 hover:bg-yellow-500 rounded-2xl"><Pause size={28} /></button>
            ) : (
              <button onClick={onResume} className="p-4 bg-green-600 hover:bg-green-500 rounded-2xl"><Play size={28} /></button>
            )}
            <button onClick={() => onBias(5)} className="p-3 bg-gray-800 hover:bg-gray-700 rounded-xl" title="+5 W"><Plus size={20} /></button>
            <button onClick={onSkip} className="p-3 bg-gray-800 hover:bg-gray-700 rounded-xl" title="Skip segment"><SkipForward size={20} /></button>
            <button onClick={onEnd} className="p-3 bg-red-700 hover:bg-red-600 rounded-xl" title="End ride"><Square size={20} /></button>
          </div>
        )}

        {finished && (
          <div className="space-y-3">
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-center">
              <CheckCircle size={32} className="text-green-400 mx-auto mb-2" />
              <div className="font-semibold">Workout complete</div>
              <div className="text-sm text-gray-500">
                {fmt(sessionState.elapsedSec || 0)} · {telemetry.powerWatts ? `avg derived on save` : ''}
              </div>
            </div>
            {savedResult?.error ? (
              <div className="bg-red-900/30 border border-red-800 rounded-lg p-3 text-red-300 text-sm">{savedResult.error}</div>
            ) : savedResult ? (
              <div className="bg-green-900/30 border border-green-800 rounded-lg p-3 text-green-300 text-sm">
                Saved {savedResult.uploaded ? '+ uploaded to Intervals.icu' : ''}
              </div>
            ) : null}
            <button
              onClick={onSave}
              disabled={saving || savedResult}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-800 disabled:text-gray-600 rounded-xl font-semibold flex items-center justify-center gap-2 transition"
            >
              <Save size={18} /> {saving ? 'Saving…' : 'Save & Upload to Intervals'}
            </button>
            <button onClick={onExit} className="w-full py-3 bg-gray-800 hover:bg-gray-700 rounded-xl font-semibold">Done</button>
          </div>
        )}
      </div>
    </div>
  );
};

export default RideScreen;
