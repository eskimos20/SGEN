import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCalendar } from '../context/CalendarContext';
import api from '../api/axios';
import { TelemetryStore } from '../workoutmode/session/TelemetryStore';
import { DeviceHub } from '../workoutmode/devices/DeviceHub';
import { PairedDeviceStore } from '../workoutmode/devices/PairedDeviceStore';
import { WorkoutTimeline } from '../workoutmode/session/WorkoutTimeline';
import { ErgSession } from '../workoutmode/session/ErgSession';
import { SessionRecorder } from '../workoutmode/session/SessionRecorder';
import DevicePanel from '../components/workoutmode/DevicePanel';
import WorkoutPicker from '../components/workoutmode/WorkoutPicker';
import RideScreen from '../components/workoutmode/RideScreen';

/**
 * Workout Mode — TrainerRoad-style indoor session page.
 * Three phases: devices → pick workout → ride.
 */
const WorkoutMode = () => {
  const { user } = useAuth();
  const { calendarEvents, fetchCalendarData } = useCalendar();

  // Phase: 'devices' → 'pick' → 'ride'
  const [phase, setPhase] = useState('devices');
  const [workout, setWorkout] = useState(null);       // {name, steps, description, source}
  const [session, setSession] = useState(null);       // live ErgSession
  const [telemetryState, setTelemetryState] = useState({});
  const [sessionState, setSessionState] = useState({});
  const [saving, setSaving] = useState(false);
  const [savedResult, setSavedResult] = useState(null);

  // Long-lived singletons — kept in refs so they survive re-renders.
  const telemetryRef = useRef(null);
  const hubRef = useRef(null);
  const storeRef = useRef(null);
  const recorderRef = useRef(null);

  if (!telemetryRef.current) {
    telemetryRef.current = new TelemetryStore();
    hubRef.current = new DeviceHub(telemetryRef.current);
    storeRef.current = new PairedDeviceStore(user?.username || 'anon', api);
    telemetryRef.current.addEventListener('telemetry', (e) => setTelemetryState({ ...e.detail }));
  }

  const hub = hubRef.current;
  const store = storeRef.current;
  const telemetry = telemetryRef.current;

  // Sync remembered devices once on mount.
  useEffect(() => { store.sync(); }, [store]);

  // Rider weight for vendor protocols — from user profile if present.
  const riderWeightKg = useCallback(() => user?.weightKg || user?.weight || 75, [user]);

  // ── Scheduled workout lookup ────────────────────────────────────
  const todaysWorkouts = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return (calendarEvents || []).filter((e) => {
      const d = (e.start_date_local || e.date || '').slice(0, 10);
      return d === today && (e.workout_doc?.steps?.length || e.category === 'WORKOUT');
    });
  }, [calendarEvents]);

  useEffect(() => {
    if (!calendarEvents?.length) {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      fetchCalendarData?.(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`,
        `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())}`);
    }
  }, [calendarEvents, fetchCalendarData]);

  // ── Workout selection ──────────────────────────────────────────
  const startWorkout = useCallback(async (w) => {
    const ftp = w.indoorFtp || w.ftp || 200;
    const timeline = new WorkoutTimeline(w.steps, ftp);
    if (!timeline.segments.length) return;
    setWorkout({ ...w, ftp, timeline });

    // Requires a connected trainer — otherwise preview only.
    if (hub.trainer) {
      const sess = new ErgSession(timeline, hub.trainer, telemetry);
      hub.ergSession = sess;
      sess.addEventListener('state', (e) => setSessionState({ ...e.detail }));
      setSession(sess);
      recorderRef.current = new SessionRecorder({
        name: w.name || 'Workout',
        description: w.description || '',
      });
      setPhase('ride');
    } else {
      // Preview — let the user see the graph before connecting.
      setPhase('ride');
    }
  }, [hub, telemetry]);

  const beginRide = useCallback(async () => {
    if (!session) return;
    await session.start();
  }, [session]);

  const endRide = useCallback(async () => {
    if (!session) return;
    await session.stop();
    recorderRef.current?.finalize(telemetry.samples);
  }, [session, telemetry]);

  // ── Save + upload ──────────────────────────────────────────────
  const saveSession = useCallback(async () => {
    if (!recorderRef.current) return;
    setSaving(true);
    try {
      const res = await api.post('/workout/sessions', recorderRef.current.toPayload(workout?.ftp));
      setSavedResult(res.data);
    } catch (e) {
      setSavedResult({ error: e.response?.data?.message || e.message });
    } finally {
      setSaving(false);
    }
  }, [workout]);

  const backToDevices = useCallback(() => {
    setSession(null);
    setWorkout(null);
    setSavedResult(null);
    setSessionState({});
    telemetry.reset();
    setPhase('devices');
  }, [telemetry]);

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      {phase === 'devices' && (
        <DevicePanel
          hub={hub}
          store={store}
          riderWeightKg={riderWeightKg}
          onContinue={() => setPhase('pick')}
        />
      )}
      {phase === 'pick' && (
        <WorkoutPicker
          todaysWorkouts={todaysWorkouts}
          onSelect={startWorkout}
          onBack={() => setPhase('devices')}
          trainerConnected={!!hub.trainer}
        />
      )}
      {phase === 'ride' && workout && (
        <RideScreen
          workout={workout}
          session={session}
          sessionState={sessionState}
          telemetry={telemetryState}
          trainerConnected={!!hub.trainer}
          onStart={beginRide}
          onEnd={endRide}
          onPause={() => session?.pause()}
          onResume={() => session?.resume()}
          onSkip={() => session?.skipSegment()}
          onBias={(d) => session?.adjustBias(d)}
          onSave={saveSession}
          onExit={backToDevices}
          saving={saving}
          savedResult={savedResult}
        />
      )}
    </div>
  );
};

export default WorkoutMode;
