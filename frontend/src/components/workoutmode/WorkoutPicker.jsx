import { useState, useEffect, useCallback } from 'react';
import { Calendar, Search, ArrowLeft, Bike, Clock, Zap, Loader2, SlidersHorizontal } from 'lucide-react';
import api from '../../api/axios';
import { flattenSteps, calculateWorkoutMetrics } from '../../utils/workoutUtils';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';
import { CATEGORIES } from '../../hooks/useWorkoutSearch';

const fmtDur = (s) => {
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}min`;
};

const DURATIONS = [
  { id: '', label: 'Any duration' },
  { id: '0-45', label: 'Under 45 min', min: 0, max: 45 },
  { id: '45-60', label: '45–60 min', min: 45, max: 60 },
  { id: '60-90', label: '60–90 min', min: 60, max: 90 },
  { id: '90-120', label: '90–120 min', min: 90, max: 120 },
  { id: '120+', label: 'Over 2h', min: 120, max: null },
];

const TSS_RANGES = [
  { id: '', label: 'Any TSS' },
  { id: '0-40', label: '0–40 (easy)', min: 0, max: 40 },
  { id: '40-70', label: '40–70', min: 40, max: 70 },
  { id: '70-100', label: '70–100', min: 70, max: 100 },
  { id: '100+', label: '100+ (hard)', min: 100, max: null },
];

/** Mini bar-chart of a workout's steps in zone colors. */
const WorkoutPreview = ({ steps }) => {
  const flat = flattenSteps(steps || []);
  const total = flat.reduce((a, s) => a + (s.duration || 0), 0) || 1;
  const maxPct = Math.max(120, ...flat.map((s) => Math.max(s.power?.value ?? 0, s.power?.end ?? 0))) * 1.1;
  return (
    <div className="flex h-12 gap-px rounded overflow-hidden items-end bg-gray-100 p-1">
      {flat.map((s, i) => {
        const pct = s.power?.value ?? ((s.power?.start + s.power?.end) / 2) ?? 0;
        const hi = Math.max(s.power?.value ?? 0, s.power?.end ?? pct);
        const { color } = zoneColor(pct);
        return (
          <div
            key={i}
            style={{ width: `${((s.duration || 0) / total) * 100}%`, backgroundColor: color, height: `${Math.max(10, (hi / maxPct) * 100)}%` }}
            title={`${fmtDur(s.duration)} @ ${pct}%`}
          />
        );
      })}
    </div>
  );
};

/**
 * WorkoutPicker — "Today's scheduled workout" first, then an explicit
 * filter search (nothing is fetched until the user presses Search).
 */
const WorkoutPicker = ({ todaysWorkouts, onSelect, onBack, trainerConnected }) => {
  const [categories, setCategories] = useState([]);
  const [tssRange, setTssRange] = useState('');
  const [durRange, setDurRange] = useState('');
  const [library, setLibrary] = useState('both');
  const [sortBy, setSortBy] = useState('duration');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [ftp, setFtp] = useState(200);
  const [indoorFtp, setIndoorFtp] = useState(0);
  const [showFilters, setShowFilters] = useState(true);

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

  const toggleCategory = (id) =>
    setCategories((prev) => prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]);

  const search = useCallback(async () => {
    setLoading(true);
    setSearched(true);
    try {
      const params = new URLSearchParams();
      if (categories.length) params.append('categories', categories.join(','));
      const tss = TSS_RANGES.find((r) => r.id === tssRange);
      params.append('minTss', tss?.min ?? 0);
      params.append('maxTss', tss?.max ?? 999);
      const dur = DURATIONS.find((r) => r.id === durRange);
      if (dur?.min != null) params.append('minDuration', dur.min);
      if (dur?.max != null) params.append('maxDuration', dur.max);
      params.append('sportType', 'bike');
      params.append('sortBy', sortBy);
      params.append('sortOrder', 'asc');

      const results_ = [];
      if (library === 'workout-library' || library === 'both') {
        try { results_.push(...(await api.get(`/statistics/workout-library?${params}`)).data); } catch (_) {}
      }
      if (library === 'custom-workout-library' || library === 'both') {
        try { results_.push(...(await api.get(`/statistics/custom-workouts?${params}`)).data); } catch (_) {}
      }
      setResults(results_.filter((w) => (w.workout_doc?.steps || w.steps)?.length));
      setShowFilters(false);
    } catch (_) {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [categories, tssRange, durRange, library, sortBy]);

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
    <div className="space-y-4 sm:space-y-6">
      <button onClick={onBack} className="flex items-center gap-1 text-gray-500 hover:text-gray-900 text-sm transition">
        <ArrowLeft size={16} /> Back to devices
      </button>

      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Choose workout</h2>
            <p className="text-sm text-gray-500">
              Indoor FTP: <span className="font-semibold text-gray-900">{effectiveFtp} W</span>
            </p>
          </div>
          {!trainerConnected && (
            <span className="text-xs bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full font-medium">
              Preview only — no trainer
            </span>
          )}
        </div>
      </div>

      {/* Today's scheduled */}
      {todaysWorkouts.length > 0 && (
        <div className="bg-gradient-to-r from-primary-50 to-blue-50 rounded-xl border border-primary-200 p-3 sm:p-6">
          <h2 className="text-sm font-semibold text-primary-700 uppercase tracking-wide mb-3 flex items-center gap-2">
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
                  className="w-full text-left bg-white border border-primary-200 hover:border-primary-400 hover:shadow-md rounded-xl p-4 transition group"
                >
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <div className="font-semibold text-gray-900 group-hover:text-primary-700 transition">{e.name || 'Workout'}</div>
                      <div className="text-xs text-gray-500 flex items-center gap-3 mt-1">
                        <span className="flex items-center gap-1"><Clock size={12} />{fmtDur(dur)}</span>
                        {metrics?.tss != null && <span className="flex items-center gap-1"><Zap size={12} />{metrics.tss} TSS</span>}
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-full bg-primary-100 flex items-center justify-center">
                      <Bike size={22} className="text-primary-600" />
                    </div>
                  </div>
                  <WorkoutPreview steps={steps} />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
        <button
          onClick={() => setShowFilters((v) => !v)}
          className="w-full flex items-center justify-between"
        >
          <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            <SlidersHorizontal size={18} /> Find a workout
          </h2>
          <span className="text-sm text-primary-600 font-medium">{showFilters ? 'Hide' : 'Show'} filters</span>
        </button>

        {showFilters && (
          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Category</label>
              <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => toggleCategory(cat.id)}
                    className={`px-2 py-1.5 rounded-lg font-medium text-xs transition-colors ${
                      categories.includes(cat.id) ? `${cat.color} text-white` : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Duration</label>
                <select
                  value={durRange}
                  onChange={(e) => setDurRange(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm"
                >
                  {DURATIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Intensity (TSS)</label>
                <select
                  value={tssRange}
                  onChange={(e) => setTssRange(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm"
                >
                  {TSS_RANGES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Library</label>
                <select
                  value={library}
                  onChange={(e) => setLibrary(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm"
                >
                  <option value="both">All workouts</option>
                  <option value="workout-library">Workout library</option>
                  <option value="custom-workout-library">My workouts</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Sort by</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm"
                >
                  <option value="duration">Duration</option>
                  <option value="tss">TSS</option>
                  <option value="name">Name</option>
                </select>
              </div>
            </div>

            <div className="text-center">
              <button
                onClick={search}
                disabled={loading}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-lg font-medium transition"
              >
                {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                Search workouts
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Results */}
      {searched && !showFilters && (
        <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">{results.length} workout{results.length === 1 ? '' : 's'} found</h2>
            <button onClick={() => setShowFilters(true)} className="text-sm text-primary-600 font-medium hover:underline">Change filters</button>
          </div>
          <div className="space-y-2">
            {!loading && results.length === 0 && (
              <div className="text-center py-8 text-gray-500 text-sm">No workouts match — widen the filters and try again</div>
            )}
            {results.map((w, i) => {
              const steps = w.workout_doc?.steps || w.steps || [];
              const flat = flattenSteps(steps);
              const dur = flat.reduce((a, s) => a + (s.duration || 0), 0);
              const metrics = calculateWorkoutMetrics(w.workout_doc || { steps }, effectiveFtp);
              return (
                <button
                  key={w.id || i}
                  onClick={() => pick(w)}
                  className="w-full text-left bg-white border border-gray-200 hover:border-primary-400 hover:shadow-sm rounded-xl p-4 transition"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-gray-900">{w.name || w.description || 'Workout'}</span>
                    <div className="flex items-center gap-3 text-xs text-gray-500">
                      <span className="flex items-center gap-1"><Clock size={12} />{fmtDur(dur)}</span>
                      {metrics?.tss != null && <span className="flex items-center gap-1"><Zap size={12} />{metrics.tss}</span>}
                    </div>
                  </div>
                  {steps.length > 0 && <WorkoutPreview steps={steps} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default WorkoutPicker;
