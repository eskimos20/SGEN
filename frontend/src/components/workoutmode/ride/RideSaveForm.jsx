import { useState } from 'react';
import { Save, CheckCircle } from 'lucide-react';
import { fmt } from './rideFormat';

/* RPE 1–10 + Feel 1–5 like Intervals. */
const RPE_SCALE = [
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
];

const FEEL_SCALE = [
  { value: 1, emoji: '💪', label: 'Strong', bg: 'bg-purple-500', ring: 'ring-purple-300' },
  { value: 2, emoji: '😊', label: 'Good', bg: 'bg-green-500', ring: 'ring-green-300' },
  { value: 3, emoji: '😐', label: 'Normal', bg: 'bg-yellow-500', ring: 'ring-yellow-300' },
  { value: 4, emoji: '😕', label: 'Poor', bg: 'bg-orange-500', ring: 'ring-orange-300' },
  { value: 5, emoji: '😩', label: 'Weak', bg: 'bg-red-500', ring: 'ring-red-300' },
];

/** End-of-ride save form — the rider's own notes, not the workout's
 *  description. Owns its field state; the parent only sees the
 *  finished payload through onSave. */
const RideSaveForm = ({ workout, finished, elapsed, telemetry, saving, savedResult, onSave, onExit }) => {
  const [actName, setActName] = useState(workout.name || '');
  const [note, setNote] = useState('');
  const [rpe, setRpe] = useState(0);
  const [feel, setFeel] = useState(0);

  return (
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
                {RPE_SCALE.map(({ value, bg, ring, label }) => (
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
                {FEEL_SCALE.map(({ value, emoji, label, bg, ring }) => (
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
  );
};

export default RideSaveForm;
