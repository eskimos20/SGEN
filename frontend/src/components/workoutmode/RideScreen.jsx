import { X } from 'lucide-react';
import WorkoutGraph from './WorkoutGraph';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';
import { fmt } from './ride/rideFormat';
import RideHeader from './ride/RideHeader';
import HeroTileGrid from './ride/HeroTileGrid';
import SegmentList from './ride/SegmentList';
import SegmentProgressStrip from './ride/SegmentProgressStrip';
import RideControls from './ride/RideControls';
import RideSaveForm from './ride/RideSaveForm';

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
  const paused = sessionState.paused;
  const autoPaused = sessionState.autoPaused;

  const segments = workout.timeline.segments;
  const seg = sessionState.segment;
  const segIdx = sessionState.segmentIndex ?? -1;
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

  // Average speed derived from distance / ride time — no extra
  // telemetry tracking needed.
  const avgSpeedKmh = telemetry.distanceMeters > 0 && elapsed > 0
    ? (telemetry.distanceMeters / elapsed) * 3.6 : null;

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
      {!immersive && (
        <RideHeader
          workout={workout}
          segments={segments}
          session={session}
          finished={finished}
          paused={paused}
          autoPaused={autoPaused}
          started={sessionState.started}
          elapsed={elapsed}
          onExit={onExit}
        />
      )}

      <HeroTileGrid telemetry={telemetry} powerZone={powerZone} avgSpeedKmh={avgSpeedKmh} immersive={immersive} />

      {/* Wide row: workout segment list + graph side by side — on
          desktop (sm+) and landscape phones alike. `contents` keeps
          the wrapper transparent on narrow portrait screens. The row
          has a fixed height on sm+ so list and graph match exactly
          and the list scrolls internally. */}
      <div className={immersive
        ? 'contents sm:flex sm:gap-1.5 landscape:flex-1 landscape:min-h-0'
        : 'contents sm:flex sm:gap-4 sm:h-[26rem]'}>
      <SegmentList
        segments={segments}
        segIdx={segIdx}
        totalSec={workout.timeline.totalSec}
        elapsedF={elapsedF}
        biasWatts={sessionState.biasWatts ?? 0}
        ftp={workout.ftp}
        immersive={immersive}
      />

      {/* Workout graph — portrait gets a fixed share of the height so
          it can't swallow the tiles; landscape it fills the column. */}
      <div className={`bg-white sm:shadow-sm border border-gray-200 relative overflow-hidden ${immersive ? 'rounded-none flex-1 min-h-0 landscape:flex-1 landscape:min-w-0 flex flex-col p-2' : 'rounded-xl p-3 sm:p-4 sm:flex-1 min-w-0 sm:flex sm:flex-col'}`}>
        <div className={immersive ? 'flex-1 min-h-0' : 'sm:flex-1 sm:min-h-0'}>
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

        {seg && (
          <SegmentProgressStrip
            seg={seg}
            segIdx={segIdx}
            segments={segments}
            segZone={segZone}
            segProgress={segProgress}
            sessionState={sessionState}
            immersive={immersive}
          />
        )}
      </div>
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
          <RideControls
            sessionState={sessionState}
            onPause={onPause}
            onResume={onResume}
            onSkip={onSkip}
            onBias={onBias}
            onEnd={onEnd}
          />
        )}

        {ended && (
          <RideSaveForm
            workout={workout}
            finished={finished}
            elapsed={elapsed}
            telemetry={telemetry}
            saving={saving}
            savedResult={savedResult}
            onSave={onSave}
            onExit={onExit}
          />
        )}
      </div>
      )}
    </div>
  );
};

export default RideScreen;
