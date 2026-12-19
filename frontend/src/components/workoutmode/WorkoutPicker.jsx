import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Search, ArrowLeft, Bike, Clock, Zap } from 'lucide-react';
import api from '../../api/axios';
import { flattenSteps, calculateWorkoutMetrics } from '../../utils/workoutUtils';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';
import { useWorkoutSearch } from '../../hooks/useWorkoutSearch';
import { useWorkoutSchedule } from '../../hooks/useWorkoutSchedule';
import SearchFilters from '../search/SearchFilters';
import WorkoutCard from '../search/WorkoutCard';
import ScheduleWorkoutModal from '../search/ScheduleWorkoutModal';
import ShareWorkoutModal from '../workout/ShareWorkoutModal';
import ConfirmDialog from '../modals/ConfirmDialog';

const fmtDur = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.round(s % 60);
  if (h) return `${h}h ${m}m`;
  return sec ? `${m}:${String(sec).padStart(2, '0')}` : `${m}min`;
};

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
 * WorkoutPicker — "Today's scheduled workout" first, then the exact
 * same search experience as the Search Workouts page: SearchFilters +
 * WorkoutCard grid. Clicking a card selects it for riding.
 */
const WorkoutPicker = ({ todaysWorkouts, onSelect, onBack, trainerConnected, user, onCalendarRefresh }) => {
  const navigate = useNavigate();
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, title: '', message: '', onConfirm: null });
  const [deleteDialog, setDeleteDialog] = useState({ isOpen: false, workout: null, filename: '' });
  const [previewIndoor, setPreviewIndoor] = useState(true);
  const [shareWorkout, setShareWorkout] = useState(null);

  const {
    searchCategories,
    searchTssRange,
    setSearchTssRange,
    searchDurationRange,
    setSearchDurationRange,
    searchLibrary,
    setSearchLibrary,
    searchSportType,
    setSearchSportType,
    sortBy,
    setSortBy,
    sortOrder,
    setSortOrder,
    searchResults,
    textFilter,
    setTextFilter,
    filteredResults,
    isSearching,
    expandedWorkoutId,
    setExpandedWorkoutId,
    getFtpForWorkout,
    getSportType,
    getSportTypeDisplayName,
    toggleSearchCategory,
    handleSearchWorkouts,
    handleSortChange,
    handleDeleteWorkout,
    athleteProfile,
  } = useWorkoutSearch();

  const {
    selectedWorkout,
    showScheduleModal,
    scheduleDate,
    setScheduleDate,
    handleScheduleWorkout,
    openScheduleModal,
    closeScheduleModal,
    scheduleIndoor,
    ftp,
  } = useWorkoutSchedule(onCalendarRefresh || (() => {}), getSportType, previewIndoor);

  const pick = (w) => {
    const steps = w.workout_doc?.steps || w.steps;
    if (!steps?.length) return;
    const ftpOut = getFtpForWorkout(w, false);
    const indoorFtp = getFtpForWorkout(w, true);
    onSelect({
      name: w.name || w.description || 'Workout',
      description: w.description || '',
      steps,
      ftp: ftpOut,
      indoorFtp: indoorFtp > 0 ? indoorFtp : ftpOut,
      source: w,
    });
  };

  const handleWorkoutHover = (workout) => {
    setExpandedWorkoutId(workout.filename || workout.name || JSON.stringify(workout));
  };

  const onSearch = async () => {
    try {
      await handleSearchWorkouts();
    } catch (err) {
      setConfirmDialog({
        isOpen: true,
        title: 'Search Failed',
        message: 'Failed to search workouts. Please try again.',
        confirmText: 'OK',
        onConfirm: () => setConfirmDialog({ isOpen: false, title: '', message: '', onConfirm: null }),
        onCancel: null,
      });
    }
  };

  const onDeleteWorkout = (workout) => {
    setDeleteDialog({ isOpen: true, workout, filename: workout.filename });
  };

  const confirmDeleteWorkout = async () => {
    try {
      await handleDeleteWorkout(deleteDialog.filename);
      setDeleteDialog({ isOpen: false, workout: null, filename: '' });
    } catch (err) {
      setConfirmDialog({
        isOpen: true,
        title: 'Delete Failed',
        message: 'Failed to delete workout. Please try again.',
        confirmText: 'OK',
        onConfirm: () => setConfirmDialog({ isOpen: false, title: '', message: '', onConfirm: null }),
        onCancel: null,
      });
    }
  };

  const onShareWorkout = (workout) => setShareWorkout(workout);

  const onCopyWorkout = async (workout) => {
    try {
      const response = await api.post('/statistics/custom-workouts/copy', {
        source: workout.source,
        filename: workout.filename,
        category: workout.category,
      });
      setConfirmDialog({
        isOpen: true,
        title: 'Copied',
        message: `Workout copied as ${response.data.filename}`,
        confirmText: 'OK',
        onConfirm: () => setConfirmDialog({ isOpen: false, title: '', message: '', onConfirm: null }),
        onCancel: null,
      });
    } catch (err) {
      setConfirmDialog({
        isOpen: true,
        title: 'Copy Failed',
        message: 'Failed to copy workout. Please try again.',
        confirmText: 'OK',
        onConfirm: () => setConfirmDialog({ isOpen: false, title: '', message: '', onConfirm: null }),
        onCancel: null,
      });
    }
  };

  const onEditWorkout = (workout) => {
    navigate('/workout-creator', { state: { workout } });
  };

  const onScheduleWorkout = async () => {
    try {
      const workoutName = await handleScheduleWorkout();
      setConfirmDialog({
        isOpen: true,
        title: 'Success',
        message: `Workout "${workoutName}" scheduled successfully!`,
        confirmText: 'OK',
        onConfirm: () => setConfirmDialog({ isOpen: false, title: '', message: '', onConfirm: null }),
        onCancel: null,
      });
    } catch (err) {
      setConfirmDialog({
        isOpen: true,
        title: err.message === 'Please select a date to schedule the workout.' ? 'Date Required' : 'Schedule Failed',
        message: err.message || 'Failed to schedule workout. Please try again.',
        confirmText: 'OK',
        confirmStyle: err.message === 'Please select a date to schedule the workout.' ? undefined : 'danger',
        onConfirm: () => setConfirmDialog({ isOpen: false, title: '', message: '', onConfirm: null }),
        onCancel: null,
      });
    }
  };

  const effectiveFtp = (() => {
    const settings = athleteProfile?.sportSettings;
    if (Array.isArray(settings)) {
      const ride = settings.find((s) => s.types?.includes('Ride'));
      if (ride) return ride.indoor_ftp > 0 ? ride.indoor_ftp : (ride.ftp || 200);
    }
    return 200;
  })();

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="flex items-center gap-1 text-gray-500 hover:text-gray-900 text-sm transition">
          <ArrowLeft size={16} /> Back to devices
        </button>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-500">
            Indoor FTP: <span className="font-semibold text-gray-900">{effectiveFtp} W</span>
          </span>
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

      {/* Identical filter + results experience as Search Workouts */}
      <SearchFilters
        searchCategories={searchCategories}
        toggleSearchCategory={toggleSearchCategory}
        searchTssRange={searchTssRange}
        setSearchTssRange={setSearchTssRange}
        searchDurationRange={searchDurationRange}
        setSearchDurationRange={setSearchDurationRange}
        sortBy={sortBy}
        setSortBy={setSortBy}
        sortOrder={sortOrder}
        setSortOrder={setSortOrder}
        searchLibrary={searchLibrary}
        setSearchLibrary={setSearchLibrary}
        searchSportType={searchSportType}
        setSearchSportType={setSearchSportType}
        useIndoorFtp={previewIndoor}
        setUseIndoorFtp={setPreviewIndoor}
        onSearch={onSearch}
        isSearching={isSearching}
        handleSortChange={handleSortChange}
      />

      <div className="bg-white rounded-xl sm:shadow-sm p-3 sm:p-6">
        <div className="flex items-center justify-between mb-4 gap-3">
          <h2 className="text-lg font-semibold text-gray-900">Results</h2>
          <div className="text-sm text-gray-600">
            {filteredResults.length}{textFilter.trim() ? ` of ${searchResults.length}` : ''} workout{filteredResults.length !== 1 ? 's' : ''} found
          </div>
        </div>

        {searchResults.length > 0 && (
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={textFilter}
              onChange={(e) => setTextFilter(e.target.value)}
              placeholder="Filter results by name or description..."
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
        )}

        <div
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          onMouseLeave={() => setExpandedWorkoutId(null)}
        >
          {filteredResults.map((workout, idx) => (
            <WorkoutCard
              key={idx}
              workout={workout}
              expandedWorkoutId={expandedWorkoutId}
              onHover={handleWorkoutHover}
              onLeave={() => setExpandedWorkoutId(null)}
              onView={pick}
              onSchedule={openScheduleModal}
              onDelete={onDeleteWorkout}
              onShare={onShareWorkout}
              onCopy={onCopyWorkout}
              onEdit={onEditWorkout}
              canShare={user?.shareWorkoutsEnabled === true}
              athleteProfile={athleteProfile}
              getFtpForWorkout={getFtpForWorkout}
              useIndoorFtp={previewIndoor}
              getSportType={getSportType}
              getSportTypeDisplayName={getSportTypeDisplayName}
            />
          ))}
        </div>

        {filteredResults.length === 0 && !isSearching && (
          <div className="text-center py-12 text-gray-500">
            <Search className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>No workouts found. Try adjusting your filters.</p>
          </div>
        )}
      </div>

      <ScheduleWorkoutModal
        isOpen={showScheduleModal}
        workout={selectedWorkout}
        scheduleDate={scheduleDate}
        setScheduleDate={setScheduleDate}
        indoor={scheduleIndoor}
        ftp={ftp}
        onSchedule={onScheduleWorkout}
        onClose={closeScheduleModal}
        getSportTypeDisplayName={getSportTypeDisplayName}
      />

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        confirmStyle={confirmDialog.confirmStyle}
        onConfirm={confirmDialog.onConfirm}
        onCancel={confirmDialog.onCancel}
      />

      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        title="Delete Workout"
        message={`Are you sure you want to delete "${deleteDialog.workout?.name}"?`}
        confirmText="Delete"
        confirmStyle="danger"
        onConfirm={confirmDeleteWorkout}
        onCancel={() => setDeleteDialog({ isOpen: false, workout: null, filename: '' })}
      />

      <ShareWorkoutModal
        isOpen={!!shareWorkout}
        onClose={() => setShareWorkout(null)}
        workout={shareWorkout}
      />
    </div>
  );
};

export default WorkoutPicker;
