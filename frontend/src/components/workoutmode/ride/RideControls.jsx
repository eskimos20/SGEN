import { useRef, useEffect } from 'react';
import { Play, Pause, SkipForward, Minus, Plus, Square } from 'lucide-react';

/** Ride controls pinned at the bottom while a session exists:
 *  ±1 W bias buttons (holding repeats at ~3 W/s), pause/resume,
 *  segment skip and end ride. */
const RideControls = ({ sessionState, onPause, onResume, onSkip, onBias, onEnd }) => {
  const biasTimerRef = useRef(null);
  const startBias = (d) => {
    onBias(d);
    biasTimerRef.current = setInterval(() => onBias(d), 300);
  };
  const stopBias = () => {
    if (biasTimerRef.current) { clearInterval(biasTimerRef.current); biasTimerRef.current = null; }
  };
  useEffect(() => stopBias, []);

  const paused = sessionState.paused;
  const autoPaused = sessionState.autoPaused;

  return (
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
      {/* Bias readout — the only place ±W from the Click or the
          buttons shows up in immersive mode now that the
          interval card is gone. */}
      {(sessionState.biasWatts ?? 0) !== 0 && (
        <span className="text-xs sm:text-sm font-semibold text-primary-600 tabular-nums">
          ({sessionState.biasWatts > 0 ? '+' : ''}{sessionState.biasWatts} W)
        </span>
      )}
    </div>
  );
};

export default RideControls;
