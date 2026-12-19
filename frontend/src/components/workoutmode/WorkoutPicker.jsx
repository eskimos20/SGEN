import { useState, useEffect, useCallback } from 'react';
import { Calendar, Search, ArrowLeft, Bike, Clock, Zap } from 'lucide-react';
import api from '../../api/axios';
import { flattenSteps, calculateWorkoutMetrics } from '../../utils/workoutUtils';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';

const fmtDur = (s) => {
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}min`;
};

/** Mini bar-chart of a workout's steps in zone colors. */
const WorkoutPreview = ({ steps, ftp }) => {
  const flat = flattenSteps(steps || []);
  const total = flat.reduce((a, s) => a + (s.duration || 0), 0) || 1;
  return (
    <div className="flex h-10 gap-px rounded overflow-hidden">
      {flat.map((s, i) => {
        const pct = s.power?.value ?? s.power?.start ?? 0;
        const { color } = zoneColor(pct);
        return (
          <div
            key={i}
            style={{ width: `${((s.duration || 0) / total) * 100}%`, backgroundColor: color, height: `${Math.max(15, pct)}%`, marginTop: 'auto' }}
            title={`${fmtDur(s.duration)} @ ${pct}%`}
          />
        );
      })}
    </div>
  );
};

/**
 * WorkoutPicker — "Today's scheduled workout" first, then search.
 */
const WorkoutPicker = ({ todaysWorkouts, onSelect, onBack, trainerConnected }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [ftp, setFtp] = useState(200);
  const [indoorFtp, setIndoorFtp] = useState(0);

  // Sport settings → indoor FTP fallback (same source as WorkoutCreator).
  useEffect(() => {
    (async () => {
      try {
        const res = await api.get('/statistics/athlete-profile');
        const settings = res.data?.sportSettings;
        if (Array.isArray(settings)) {
          const ride = settings.find((s) => s.types?.includes('Ride'));
          if (ride) {
            setFtp(ride.ftp || 200);
            setIndoorFtp(ride.indoor_ftp || 0);
          }
        }
      } catch (_) { /* defaults stand */ }
    })();
  }, []);

  const effectiveFtp = indoorFtp > 0 ? indoorFtp : ftp;

  const search = useCallback(async (q) => {
    setLoading(true);
    try {
      // Both libraries in parallel — same endpoints as SearchWorkouts.
      const params = q ? `?q=${encodeURIComponent(q)}` : '';
      const [lib, custom] = await Promise.allSettled([
        api.get(`/statistics/workout-library${params}`),
        api.get(`/statistics/custom-workouts${params}`),
      ]);
      const merged = [
        ...(custom.status === 'fulfilled' ? custom.value.data || [] : []),
        ...(lib.status === 'fulfilled' ? lib.value.data || [] : []),
      ];
      // Only workouts that actually carry steps are rideable.
      setResults(merged.filter((w) => (w.workout_doc?.steps || w.steps)?.length));
    } catch (_) {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => search(query), 300);
    return () => clearTimeout(t);
  }, [query, search]);

  const pick = (w) => {
    const steps = w.workout_doc?.steps || w.steps;
    if (!steps?.length) return;
    onSelect({
      name: w.name || w.description || 'Workout',
      description: w.description || '',
      steps,
      ftp,
      indoorFtp: effectiveFtp,
      source: w,
    });
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <button onClick={onBack} className="flex items-center gap-1 text-gray-400 hover:text-white mb-6 text-sm">
        <ArrowLeft size={16} /> Devices
      </button>
      <h1 className="text-2xl font-bold mb-1">Choose workout</h1>
      <p className="text-gray-400 mb-6 text-sm">
        Indoor FTP: <span className="text-white font-semibold">{effectiveFtp} W</span>
        {!trainerConnected && <span className="text-yellow-400 ml-3">(no trainer — preview only)</span>}
      </p>

      {/* Today's scheduled */}
      {todaysWorkouts.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-semibold text-blue-400 uppercase tracking-wide mb-3 flex items-center gap-2">
            <Calendar size={14} /> Today's scheduled workout
          </h2>
          <div className="space-y-3">
            {todaysWorkouts.map((e, i) => {
              const steps = e.workout_doc?.steps || [];
              const flat = flattenSteps(steps);
              const dur = flat.reduce((a, s) => a + (s.duration || 0), 0);
              const metrics = calculateWorkoutMetrics(e.workout_doc, effectiveFtp);
              return (
                <button
                  key={e.id || i}
                  onClick={() => pick(e)}
                  className="w-full text-left bg-gradient-to-r from-blue-900/40 to-gray-900 border border-blue-800/50 hover:border-blue-500 rounded-xl p-5 transition group"
                >
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <div className="font-semibold text-lg group-hover:text-blue-300 transition">{e.name || e.description || 'Workout'}</div>
                      <div className="text-xs text-gray-400 flex items-center gap-3 mt-1">
                        <span className="flex items-center gap-1"><Clock size={12} />{fmtDur(dur)}</span>
                        {metrics?.tss != null && <span className="flex items-center gap-1"><Zap size={12} />{metrics.tss} TSS</span>}
                      </div>
                    </div>
                    <Bike size={28} className="text-blue-500" />
                  </div>
                  <WorkoutPreview steps={steps} ftp={effectiveFtp} />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search */}
      <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wide mb-3">
        {todaysWorkouts.length ? 'Or pick another' : 'All workouts'}
      </h2>
      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search workouts…"
          className="w-full bg-gray-900 border border-gray-700 rounded-lg pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
        />
      </div>
      <div className="space-y-2">
        {loading && <div className="text-center text-gray-500 py-6 text-sm">Searching…</div>}
        {!loading && results.length === 0 && (
          <div className="text-center text-gray-600 py-6 text-sm">No workouts found</div>
        )}
        {results.map((w, i) => {
          const steps = w.workout_doc?.steps || w.steps || [];
          const flat = flattenSteps(steps);
          const dur = flat.reduce((a, s) => a + (s.duration || 0), 0);
          return (
            <button
              key={w.id || i}
              onClick={() => pick(w)}
              className="w-full text-left bg-gray-900 border border-gray-800 hover:border-gray-600 rounded-xl p-4 transition"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-medium">{w.name || w.description || 'Workout'}</span>
                <span className="text-xs text-gray-500">{fmtDur(dur)}</span>
              </div>
              {steps.length > 0 && <WorkoutPreview steps={steps} ftp={effectiveFtp} />}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default WorkoutPicker;
