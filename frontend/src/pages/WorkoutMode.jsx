import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { StatusBar } from '@capacitor/status-bar';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { useAuth } from '../context/AuthContext';
import { useCalendar } from '../context/CalendarContext';
import { getCalendarDisplayRange } from '../utils/calendarUtils';
import api from '../api/axios';
import { getWorkoutRuntime } from '../workoutmode/WorkoutRuntime';
import { WorkoutTimeline } from '../workoutmode/session/WorkoutTimeline';
import { ErgSession } from '../workoutmode/session/ErgSession';
import { SessionRecorder } from '../workoutmode/session/SessionRecorder';
import { unlockAudio, soundEnabled, setSoundEnabled } from '../workoutmode/audio';
import { Volume2, VolumeX } from 'lucide-react';
import DevicePanel from '../components/workoutmode/DevicePanel';
import RideScreen from '../components/workoutmode/RideScreen';

/**
 * Workout Mode — TrainerRoad-style indoor session page.
 * Two phases: devices → ride. The ride launches today's scheduled
 * workout straight into the player — no workout search here.
 *
 * The device layer is a module singleton (getWorkoutRuntime) so BLE
 * links stay attached — and stay visible — across route changes.
 */

// The immersive full-screen player is a mobile experience only —
// desktop web keeps the normal layout while riding. Matches touch
// devices (any orientation, including landscape phones) and narrow
// viewports; the native app always counts as mobile.
const MOBILE_PLAYER_QUERY = '(pointer: coarse), (max-width: 767px)';

const WorkoutMode = () => {
  const { user } = useAuth();
  const { calendarEvents, fetchCalendarData } = useCalendar();

  // Phase: 'devices' → 'ride'
  const [phase, setPhase] = useState('devices');
  const [workout, setWorkout] = useState(null);       // {name, steps, description, source}
  const [session, setSession] = useState(null);       // live ErgSession
  const [telemetryState, setTelemetryState] = useState({});
  const [sessionState, setSessionState] = useState({});
  const [saving, setSaving] = useState(false);
  const [savedResult, setSavedResult] = useState(null);
  const [soundOn, setSoundOn] = useState(soundEnabled());

  const { telemetry, hub, store } = useMemo(
    () => getWorkoutRuntime(user?.username, api), [user?.username]);


  const recorderRef = useRef(null);
  const sessionRef = useRef(null);   // mirror of `session` for cleanup paths
  sessionRef.current = session;

  /** Kill a live session — the tick timer must never outlive the ride. */
  const disposeSession = useCallback(() => {
    sessionRef.current?.dispose();
    sessionRef.current = null;
    setSession(null);
    hub.ergSession = null;
  }, [hub]);

  // Mirror live telemetry into render state.
  useEffect(() => {
    const onTelemetry = (e) => setTelemetryState({ ...e.detail });
    telemetry.addEventListener('telemetry', onTelemetry);
    return () => telemetry.removeEventListener('telemetry', onTelemetry);
  }, [telemetry]);

  // Sync remembered devices once the store exists.
  useEffect(() => { store?.sync(); }, [store]);

  // Auto-start: the session timer arms itself the first time actual
  // pedaling shows up in telemetry — no "Start Workout" press, and the
  // trainer is left untouched until the rider is on the bike.
  useEffect(() => {
    if (!session || sessionState.started) return;
    const fresh = telemetryState.lastMetricsMs > 0
      && (Date.now() - telemetryState.lastMetricsMs) < 4000;
    if (fresh && (telemetryState.cadenceRpm ?? 0) > 0 && (telemetryState.powerWatts ?? 0) > 0) {
      session.start().catch(() => {});
    }
  }, [session, sessionState.started, telemetryState]);

  // Leaving the page (route change) kills the session timer — but the
  // device links stay up. The runtime is a module singleton, so the
  // trainer/controllers keep their GATT connections while the user
  // browses elsewhere; pagehide and explicit Disconnect do the drops.
  useEffect(() => () => { disposeSession(); }, [disposeSession]);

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

  // Athlete profile → the indoor FTP the ride runs against.
  const [athleteProfile, setAthleteProfile] = useState(null);
  useEffect(() => {
    api.get('/statistics/athlete-profile')
      .then((r) => setAthleteProfile(r.data))
      .catch(() => {});
  }, []);

  const indoorFtp = useMemo(() => {
    const settings = athleteProfile?.sportSettings;
    if (Array.isArray(settings)) {
      const ride = settings.find((s) => s.types?.includes('Ride'));
      if (ride) return ride.indoor_ftp > 0 ? ride.indoor_ftp : (ride.ftp || 200);
    }
    return 200;
  }, [athleteProfile]);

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
    setSavedResult(null);
    setSessionState({});

    // Requires a connected trainer — otherwise preview only.
    if (hub.trainer) {
      disposeSession();                 // never leave an old tick running
      telemetry.reset();                // no stale power/cadence at t=0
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
  }, [hub, telemetry, disposeSession]);

  const startScheduled = useCallback((e) => {
    unlockAudio();  // gesture — prime the AudioContext for interval beeps
    const steps = e.workout_doc?.steps || e.steps;
    if (!steps?.length) return;
    startWorkout({
      name: e.name || 'Workout',
      description: e.description || '',
      steps,
      ftp: indoorFtp,
      indoorFtp,
      source: e,
    });
  }, [indoorFtp, startWorkout]);

  const endRide = useCallback(async () => {
    if (!session) return;
    await session.stop();
    recorderRef.current?.finalize(telemetry.samples);
  }, [session, telemetry]);

  // ── Save + upload ──────────────────────────────────────────────
  const saveSession = useCallback(async (meta = {}) => {
    if (!recorderRef.current) return;
    setSaving(true);
    try {
      // finalize() only ran via endRide (manual stop) — on natural
      // completion the samples were never pulled in, leaving an
      // empty array and a lap-less TCX that Intervals 422s.
      recorderRef.current.finalize(telemetry.samples);
      const res = await api.post('/workout/sessions',
        recorderRef.current.toPayload(workout?.ftp, meta, workout?.timeline?.segments || []));
      setSavedResult(res.data);
      // The upload lands in the mirror immediately — refresh the
      // calendar context so the ride shows up without a page reload.
      const { oldest, newest } = getCalendarDisplayRange(new Date());
      fetchCalendarData?.(oldest, newest);
    } catch (e) {
      setSavedResult({ error: e.response?.data?.message || e.message });
    } finally {
      setSaving(false);
    }
  }, [workout, telemetry, fetchCalendarData]);

  const backToDevices = useCallback(() => {
    disposeSession();
    setWorkout(null);
    setSavedResult(null);
    setSessionState({});
    telemetry.reset();
    setPhase('devices');
  }, [telemetry, disposeSession]);

  const steps = [
    { id: 'devices', label: 'Devices' },
    { id: 'ride', label: 'Ride' },
  ];
  const stepIndex = steps.findIndex((s) => s.id === phase);

  // Immersive player (mobile/native only): from the moment Start
  // Workout is pressed the ride takes over the whole viewport — app
  // menus and page chrome hide behind a full-screen overlay so the
  // graph and tiles get maximum space. Any pause (manual or auto-pause
  // from coasting) drops back to the normal layout; pedaling again
  // restores it.
  const [mobileView, setMobileView] = useState(() =>
    Capacitor.isNativePlatform() || window.matchMedia(MOBILE_PLAYER_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_PLAYER_QUERY);
    const update = () => setMobileView(Capacitor.isNativePlatform() || mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const sessionEnded = sessionState.stopped || sessionState.finished;
  const immersive = mobileView && phase === 'ride' && !!session
    && !sessionState.paused && !sessionState.autoPaused && !sessionEnded;

  // Native: while the immersive player is up the status bar hides so
  // the ride uses the full screen surface, and orientation is locked
  // to "any" — full sensor rotation even when the phone's system
  // auto-rotate is off. Restored on pause/exit/unmount.
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !immersive) return undefined;
    StatusBar.hide().catch(() => {});
    ScreenOrientation.lock({ orientation: 'any' }).catch(() => {});
    return () => {
      StatusBar.show().catch(() => {});
      ScreenOrientation.unlock().catch(() => {});
    };
  }, [immersive]);

  return (
    <div className="w-full max-w-[1600px] mx-auto space-y-4 sm:space-y-6 p-2 sm:p-4 lg:p-6">
      {/* Header + steps */}
      <div className="bg-gradient-to-r from-primary-50 to-blue-50 rounded-xl sm:shadow-sm p-3 sm:p-6 border-b sm:border border-gray-200">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Workout Mode</h1>
            <p className="text-gray-600 mt-1">Connect your trainer and ride today's scheduled workout</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                const on = !soundOn;
                setSoundEnabled(on);
                setSoundOn(on);
                if (on) unlockAudio();
              }}
              className="p-2 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-white/70 transition mr-1"
              title={soundOn ? 'Mute interval sounds' : 'Enable interval sounds'}
            >
              {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            {steps.map((s, i) => (
              <div key={s.id} className="flex items-center">
                {i > 0 && <div className={`w-6 sm:w-8 h-px mx-1 ${i <= stepIndex ? 'bg-primary-400' : 'bg-gray-300'}`} />}
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition ${
                  i === stepIndex ? 'bg-primary-600 text-white'
                    : i < stepIndex ? 'bg-primary-100 text-primary-700'
                    : 'bg-white/60 text-gray-500'
                }`}>
                  <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    i === stepIndex ? 'bg-white/25' : i < stepIndex ? 'bg-primary-600 text-white' : 'bg-gray-200 text-gray-500'
                  }`}>{i + 1}</span>
                  <span className="hidden sm:inline">{s.label}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {phase === 'devices' && (
        <DevicePanel
          hub={hub}
          store={store}
          riderWeightKg={riderWeightKg}
          todaysWorkouts={todaysWorkouts}
          onStart={startScheduled}
          athleteProfile={athleteProfile}
          indoorFtp={indoorFtp}
        />
      )}
      {phase === 'ride' && workout && (
        immersive ? (
          // Full-viewport overlay rendered through a portal so no
          // ancestor (header/main/overflow) can clip or out-stack it.
          // overflow-hidden + the compact immersive layout make
          // everything fit without scrolling.
          createPortal(
            <div className="fixed inset-0 z-[100] bg-gray-50 overflow-hidden">
            <RideScreen
              workout={workout}
              session={session}
              sessionState={sessionState}
              telemetry={telemetryState}
              trainerConnected={!!hub.trainer}
              onEnd={endRide}
              onPause={() => session?.pause()}
              onResume={() => session?.resume()}
              onSkip={() => session?.skipSegment()}
              onBias={(d) => session?.adjustBias(d)}
              onSave={saveSession}
              onExit={backToDevices}
              saving={saving}
              savedResult={savedResult}
              immersive
            />
            </div>,
            document.body
          )
        ) : (
          <RideScreen
            workout={workout}
            session={session}
            sessionState={sessionState}
            telemetry={telemetryState}
            trainerConnected={!!hub.trainer}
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
        )
      )}
    </div>
  );
};

export default WorkoutMode;
