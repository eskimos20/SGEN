/**
 * WorkoutRuntime — module-level singleton holding the device layer
 * for the whole SPA lifetime.
 *
 * Web Bluetooth connections live in the browser, not in React state —
 * if the hub were created inside the page component it would be lost
 * on every route change while the actual GATT links stayed up,
 * leaving devices "connected but invisible". Holding the runtime here
 * means navigation away and back shows the same live devices.
 */
import { TelemetryStore } from './session/TelemetryStore.js';
import { DeviceHub } from './devices/DeviceHub.js';
import { PairedDeviceStore } from './devices/PairedDeviceStore.js';

let runtime = null;

/**
 * @param {string} username current user — devices roster is per-account
 * @param {Object} api axios instance for the paired-device API
 */
export function getWorkoutRuntime(username, api) {
  if (!runtime) {
    const telemetry = new TelemetryStore();
    const hub = new DeviceHub(telemetry);
    runtime = { telemetry, hub, store: null };
    // A closed tab orphans the GATT link — the peripheral keeps it
    // until its supervision timeout (10-30s), blocking reconnects.
    // Drop every link synchronously so the slot frees immediately.
    window.addEventListener('pagehide', () => {
      for (const d of hub.devices.values()) {
        try { d.link.disconnect(); } catch (_) { /* link already down */ }
      }
    });
  }
  if (!runtime.store && username) {
    runtime.store = new PairedDeviceStore(username, api);
  }
  return runtime;
}
