import { Bluetooth, Loader2 } from 'lucide-react';
import { webBleSupported, leScanSupported } from '../../workoutmode/transport/WebBleLink';
import { flattenSteps, calculateWorkoutMetrics } from '../../utils/workoutUtils';
import WorkoutCard from '../search/WorkoutCard';
import DeviceRow from './devicePanel/DeviceRow';
import BleWarnings from './devicePanel/BleWarnings';
import ScanResults from './devicePanel/ScanResults';
import { useDeviceConnections } from './devicePanel/useDeviceConnections';
import { IS_NATIVE } from './devicePanel/bleEnvironment';

/** Shape a calendar event into the workout object the shared
 *  WorkoutCard renders — name, tss, duration and description come
 *  from the event payload or are derived from its steps. */
const asWorkout = (e, ftp) => {
  const steps = e.workout_doc?.steps || [];
  const durMin = Math.round(flattenSteps(steps).reduce((a, s) => a + (s.duration || 0), 0) / 60);
  const metrics = calculateWorkoutMetrics(e.workout_doc, ftp);
  return {
    ...e,
    name: e.name || 'Workout',
    source: 'scheduled',
    tss: e.tss ?? e.workout_doc?.tss ?? metrics?.tss,
    duration: e.workout_doc?.duration ?? e.duration ?? durMin,
    description: e.description || e.workout_doc?.description || '',
    workout_doc: e.workout_doc,
    sportType: 'bike',
    filename: `event-${e.id}`,
  };
};

/**
 * DevicePanel — composition root for the BLE device list: environment
 * warnings, connected/remembered roster, inline scan results and
 * today's scheduled workout. The connection state machine lives in
 * useDeviceConnections.
 */
const DevicePanel = ({ hub, store, riderWeightKg, todaysWorkouts = [], onStart, athleteProfile, indoorFtp = 200 }) => {
  const {
    devices, paired, scanning, connecting, error, found, adapterReady,
    scanBle, startScan, stopScan, connectFound, connectRemembered, forget,
  } = useDeviceConnections({ hub, store, riderWeightKg });

  const bleOk = IS_NATIVE || webBleSupported();
  const inlineScan = IS_NATIVE || leScanSupported();
  const readyCount = devices.filter((d) => d.state === 'READY').length;

  // One unified device list: live roster entries first, then
  // remembered devices that aren't attached right now. Match on
  // name+role too — Chrome can mint a new device.id between sessions,
  // which would otherwise show the same physical device twice (once
  // live under its new id, once remembered under the stale one).
  const rememberedOnly = paired.filter((d) => !devices.some((x) =>
    x.address === d.address ||
    (d.name && d.name !== 'Unknown' && x.name === d.name &&
      (x.role === d.role || x.role === 'unknown' || d.role === 'unknown'))));
  const roster = [...devices, ...rememberedOnly];

  return (
    <div className="space-y-4 sm:space-y-6">
      <BleWarnings adapterReady={adapterReady} bleOk={bleOk} />

      {/* Devices — live roster + remembered devices in one list,
          remembered rows get Connect / forget actions. */}
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
        <div className="flex items-center justify-between mb-4 gap-3">
          <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            <Bluetooth size={20} className="text-primary-600" /> Connected devices
            <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${readyCount ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
              {readyCount} active
            </span>
          </h2>
          {inlineScan ? (
            <button
              onClick={scanning ? stopScan : startScan}
              disabled={!bleOk}
              className={`px-3 sm:px-4 py-2 rounded-lg font-medium transition-colors text-xs sm:text-sm inline-flex items-center gap-1.5 ${
                scanning
                  ? 'border border-gray-300 text-gray-700 bg-white hover:bg-gray-100'
                  : 'bg-primary-600 text-white hover:bg-primary-700 disabled:bg-gray-200 disabled:text-gray-400'
              }`}
            >
              {scanning && <Loader2 size={14} className="animate-spin" />}
              {scanning ? 'Stop' : 'Scan'}
            </button>
          ) : (
            <button
              onClick={scanBle}
              disabled={scanning || !bleOk}
              className="px-3 sm:px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-semibold disabled:bg-gray-200 disabled:text-gray-400 text-xs sm:text-sm"
            >
              {scanning ? 'Pick a device…' : 'Scan'}
            </button>
          )}
        </div>
        <div className="space-y-2">
          {roster.length === 0 ? (
            <div className="text-center py-8 text-gray-500 text-sm">
              <Bluetooth size={32} className="mx-auto mb-3 text-gray-300" />
              No devices yet — scan to add your trainer and controllers
            </div>
          ) : roster.map((d) => (
            <DeviceRow
              key={d.address}
              d={d}
              connected={d.state === 'READY'}
              showConnect={d.state !== 'READY'}
              busy={connecting === d.address}
              onConnect={connectRemembered}
              onForget={forget}
            />
          ))}
        </div>
      </div>

      {(scanning || found.length > 0) && (
        <ScanResults scanning={scanning} found={found} connecting={connecting} onConnect={connectFound} />
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>
      )}

      {/* Today's scheduled workout — the exact same card the Search
          Workouts grid renders, full-width like Connected devices,
          and its bottom action is Start Workout instead of Schedule. */}
      {todaysWorkouts.length > 0 && (
        <div className="space-y-3">
          {todaysWorkouts.map((e, i) => (
            <WorkoutCard
              key={e.id || i}
              workout={asWorkout(e, indoorFtp)}
              chartHeight="h-28"
              expandedWorkoutId={`event-${e.id}`}
              onHover={() => {}}
              onLeave={() => {}}
              onView={() => onStart(e)}
              athleteProfile={athleteProfile}
              getFtpForWorkout={() => indoorFtp}
              useIndoorFtp={true}
              getSportType={() => 'bike'}
              getSportTypeDisplayName={() => 'Cycling'}
              canShare={false}
              actionLabel="Start Workout"
              onAction={() => onStart(e)}
            />
          ))}
        </div>
      )}

      {todaysWorkouts.length === 0 && (
        <div className="text-center">
          <span className="text-sm font-medium text-red-600">
            No scheduled workout today — you need a scheduled workout to start a ride
          </span>
        </div>
      )}
    </div>
  );
};

export default DevicePanel;
