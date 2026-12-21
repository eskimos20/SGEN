import { useState, useEffect, useCallback, useRef } from 'react';
import { Bluetooth, Trash2, Zap, Heart, Gamepad2, Bike, Loader2, Radio, SignalHigh, SignalMedium, SignalLow } from 'lucide-react';
import { WebBleLink, webBleSupported, requestDevice, grantedDevices, leScanSupported, startInlineScan, cachedDevice, cachedDeviceByName } from '../../workoutmode/transport/WebBleLink';
import { CapacitorBleLink, nativeBleSupported, startNativeScan } from '../../workoutmode/transport/CapacitorBleLink';
import { OPTIONAL_SERVICES } from '../../workoutmode/protocol/BleIds';
import { classifyDevice } from '../../workoutmode/devices/DeviceClassifier';
import { flattenSteps, calculateWorkoutMetrics } from '../../utils/workoutUtils';
import WorkoutCard from '../search/WorkoutCard';

const ROLE_META = {
  trainer: { icon: Bike, label: 'Trainer', color: 'text-orange-600', bg: 'bg-orange-100' },
  controller: { icon: Gamepad2, label: 'Controller', color: 'text-blue-600', bg: 'bg-blue-100' },
  hr: { icon: Heart, label: 'Heart Rate', color: 'text-red-600', bg: 'bg-red-100' },
  power: { icon: Zap, label: 'Power Meter', color: 'text-yellow-600', bg: 'bg-yellow-100' },
  unknown: { icon: Radio, label: 'Device', color: 'text-gray-600', bg: 'bg-gray-100' },
};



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

/** One device row. Defined at module level — a component created
 *  inside the panel's render remounts on every telemetry tick and
 *  its buttons visibly flicker under the cursor. */
const DeviceRow = ({ d, connected, showConnect, busy, onConnect, onForget }) => {
  const meta = ROLE_META[d.role] || ROLE_META.unknown;
  const Icon = meta.icon;
  return (
    <div className={`flex items-center gap-4 p-4 rounded-xl border transition ${
      connected ? 'bg-green-50 border-green-200' : 'bg-white border-gray-200 hover:border-gray-300'
    }`}>
      <div className={`w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 ${connected ? meta.bg : 'bg-gray-100'}`}>
        <Icon size={22} className={connected ? meta.color : 'text-gray-400'} />
      </div>
      <div className="flex-1 min-w-0">
        <div className={`font-medium truncate ${connected ? 'text-gray-900' : 'text-gray-600'}`}>{d.name}</div>
        <div className="text-xs text-gray-500">
          {meta.label}{d.side && d.side !== 'NONE' ? ` · ${d.side === 'LEFT' ? 'Left' : 'Right'}` : ''}
        </div>
      </div>
      {busy && <Loader2 size={18} className="animate-spin text-primary-500" />}
      {connected ? (
        <>
          <span className="flex items-center gap-1.5 text-xs font-medium text-green-700 bg-green-100 px-2.5 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" /> Connected
          </span>
          <button onClick={() => onForget(d)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition" title="Disconnect & forget">
            <Trash2 size={16} />
          </button>
        </>
      ) : showConnect && (
        <>
          {!busy && (
            <button
              onClick={() => onConnect(d)}
              className="px-3 py-1.5 text-sm font-medium text-primary-600 hover:bg-primary-50 rounded-lg transition"
            >
              Connect
            </button>
          )}
          <button onClick={() => onForget(d)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition" title="Forget">
            <Trash2 size={16} />
          </button>
        </>
      )}
    </div>
  );
};

/**
 * DevicePanel — GearLink-style device list over Web Bluetooth:
 * scan + connect, connected roster, remembered devices.
 */
/** On the native app BLE goes through the Capacitor plugin — Web
 *  Bluetooth doesn't exist inside the WebView. */
const IS_NATIVE = nativeBleSupported();

// Android deviceIds are MACs — anything else (e.g. a Chrome-minted
// id synced from a web pairing) is rejected by the plugin with
// "invalid device id" and can never connect natively.
const MAC_RE = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;

const DevicePanel = ({ hub, store, riderWeightKg, todaysWorkouts = [], onStart, athleteProfile, indoorFtp = 200 }) => {
  const [devices, setDevices] = useState([]);
  const [paired, setPaired] = useState(store?.list() || []);
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState(null);
  const [error, setError] = useState(null);
  const [found, setFound] = useState([]);           // inline scan hits
  const [adapterReady, setAdapterReady] = useState(true);
  const scanRef = useRef(null);

  const bleOk = IS_NATIVE || webBleSupported();
  const inlineScan = IS_NATIVE || leScanSupported();

  /** Why navigator.bluetooth is missing — pick the hint that matches
   *  the actual blocker instead of blaming the browser:
   *   - insecure context (http:// on a LAN) hides the API entirely
   *   - on Linux every Chromium build gates Web Bluetooth behind the
   *     Experimental Web Platform features flag */
  const bleBlocker = (() => {
    if (bleOk) return null;
    if (typeof window !== 'undefined' && !window.isSecureContext) return 'insecure';
    const ua = navigator.userAgent || '';
    const platform = navigator.userAgentData?.platform || ua;
    if (/linux/i.test(platform) && !/android/i.test(ua)) return 'linux-flag';
    return 'unsupported';
  })();

  // OS the adapter hint should target — userAgentData.platform is the
  // reliable signal, with the UA string as fallback.
  const os = (() => {
    const ua = navigator.userAgent || '';
    const platform = navigator.userAgentData?.platform || ua;
    if (/android/i.test(ua)) return 'android';
    if (/windows/i.test(platform)) return 'windows';
    if (/mac/i.test(platform)) return 'macos';
    if (/linux/i.test(platform)) return 'linux';
    if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
    return 'other';
  })();

  // getAvailability() reports the OS adapter state Chrome sees. On
  // Windows it can be a false negative (Chrome needs a restart after BT
  // is toggled, or the site lacks Bluetooth permission) — the picker
  // does its own check, so trying Scan is still worthwhile.
  const adapterHint = {
    windows: 'Chrome can\'t see a Bluetooth adapter. On Windows, check Settings → Bluetooth & devices AND Settings → Privacy & security → Bluetooth → "Let apps access Bluetooth" / "Let desktop apps access Bluetooth" — Chrome is blocked as a desktop app when those are off. Then restart Chrome completely. Chrome\'s view: chrome://bluetooth-internals.',
    macos: 'Chrome can\'t see a Bluetooth adapter. Turn Bluetooth on and allow the browser in System Settings → Privacy & Security → Bluetooth, then restart the browser. If it\'s on, try Scan anyway.',
    linux: 'No Bluetooth adapter found — turn Bluetooth on and make sure BlueZ is running, then reload.',
    android: 'Turn Bluetooth on in system settings, then reload.',
    ios: 'Turn Bluetooth on in system settings, then reload.',
    other: 'No Bluetooth adapter found — turn Bluetooth on, then reload.',
  }[os];

  // navigator.bluetooth exists even with the adapter off/missing —
  // getAvailability() (and its change event) tells the real state.
  useEffect(() => {
    if (IS_NATIVE || !webBleSupported() || !navigator.bluetooth.getAvailability) return;
    let alive = true;
    const update = (v) => { if (alive) setAdapterReady(v); };
    navigator.bluetooth.getAvailability().then(update).catch(() => {});
    const onChange = (e) => update(e.value);
    navigator.bluetooth.addEventListener('availabilitychanged', onChange);
    return () => {
      alive = false;
      navigator.bluetooth.removeEventListener('availabilitychanged', onChange);
    };
  }, []);

  useEffect(() => {
    const onDevices = (e) => setDevices(e.detail);
    hub.addEventListener('devices', onDevices);
    setDevices([...hub.devices.values()].map((d) => ({
      address: d.link.address, name: d.name, role: d.role, side: d.side, state: d.state,
    })));
    return () => hub.removeEventListener('devices', onDevices);
  }, [hub]);

  // A dropped link lingers in the roster as DISCONNECTED — it must
  // not count as "connected", or the remembered Connect button and
  // auto-reconnect would both skip it forever.
  const connectedAddrs = new Set(devices.filter((d) => d.state !== 'DISCONNECTED').map((d) => d.address));

  /** Chrome's "no longer in range" almost always means the device is
   *  busy — BLE devices accept only one central connection. */
  const friendlyError = (e) => {
    const msg = e?.message || '';
    if (msg.includes('range') || e?.name === 'NetworkError') {
      return 'Could not connect — the device may already be connected to another app (Zwift, Garmin Connect, a phone) or browser tab. Disconnect it there and try again.';
    }
    return msg || 'Connection failed';
  };

  const attachBle = useCallback(async (device, manufacturerByte = null) => {
    setConnecting(device.id);
    setError(null);
    let link;
    try {
      link = device.native ? new CapacitorBleLink(device) : new WebBleLink(device, manufacturerByte);
      await link.connect();
      await hub.attach(link, riderWeightKg);
      await store?.remember({
        address: device.id, name: device.name || 'Unknown',
        role: hub.devices.get(device.id)?.role || 'unknown',
        transport: device.native ? 'capacitor' : 'webble',
      });
      setPaired(store?.list() || []);
    } catch (e) {
      setError(friendlyError(e));
      try { await link?.disconnect?.(); } catch (_) { /* link may be down */ }
    } finally {
      setConnecting(null);
    }
  }, [hub, store, riderWeightKg]);

  /**
   * Native reconnect. A record paired on this device stores the MAC
   * and connects directly; a record synced from a web pairing carries
   * Chrome's minted id, which Android rejects as "invalid device id"
   * — heal it by scanning for the same name and re-pairing under the
   * real MAC (store.remember retires the stale row).
   */
  const nativeReconnect = useCallback(async (rec) => {
    if (MAC_RE.test(rec.address || '')) {
      await attachBle({ id: rec.address, name: rec.name, native: true });
      return;
    }
    if (!rec.name || rec.name === 'Unknown') return;
    let handle = null;
    let done = false;
    const hit = await new Promise((resolve) => {
      const timer = setTimeout(() => { done = true; resolve(null); }, 8000);
      startNativeScan(OPTIONAL_SERVICES, (h) => {
        if (done || h.device.name !== rec.name) return;
        done = true;
        clearTimeout(timer);
        resolve(h);
      }).then((h) => {
        handle = h;
        if (done) h.stop();
      }).catch(() => {
        if (!done) { done = true; clearTimeout(timer); resolve(null); }
      });
    });
    handle?.stop();
    if (hit) await attachBle(hit.device);
  }, [attachBle]);

  /** Native picker fallback — used where requestLEScan is unavailable. */
  const scanBle = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      const device = await requestDevice(OPTIONAL_SERVICES);
      if (device) await attachBle(device);
    } catch (e) {
      // NotFoundError means the user cancelled the picker — but Chrome
      // throws the same error when the adapter itself is unavailable
      // ("Bluetooth adapter not available"). Surface it in that case
      // instead of failing silently.
      if (e.name !== 'NotFoundError' || !adapterReady) {
        setError(e.message || 'Scan failed');
      }
    } finally {
      setScanning(false);
    }
  }, [attachBle, adapterReady]);

  /** Inline scan — devices stream into the list, no browser picker.
   *  If requestLEScan just proved unusable (the Linux permission
   *  prompt that always "cancels"), fall back to the requestDevice
   *  picker for this click; future clicks take the picker path
   *  directly since leScanSupported() now returns false. */
  const startScan = useCallback(async () => {
    setError(null);
    setFound([]);
    setScanning(true);
    try {
      const starter = IS_NATIVE ? startNativeScan : startInlineScan;
      scanRef.current = await starter(OPTIONAL_SERVICES, (hit) => {
        setFound((prev) => {
          const next = prev.filter((p) => p.device.id !== hit.device.id);
          next.push(hit);
          return next.sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999));
        });
      });
    } catch (e) {
      setScanning(false);
      if (!IS_NATIVE && !leScanSupported()) {
        await scanBle();
        return;
      }
      setError(e.message || 'Scan failed');
    }
  }, [scanBle]);

  const stopScan = useCallback(() => {
    scanRef.current?.stop();
    scanRef.current = null;
    setScanning(false);
  }, []);

  // Always leave the radio quiet when the panel unmounts.
  useEffect(() => () => scanRef.current?.stop(), []);

  const connectFound = useCallback(async (hit) => {
    stopScan();
    await attachBle(hit.device, hit.manufacturerByte);
    setFound((prev) => prev.filter((p) => p.device.id !== hit.device.id));
  }, [stopScan, attachBle]);

  /**
   * Auto-reconnect every remembered device — silently. Devices the
   * page already holds (device cache or the browser grant list) can
   * be re-connected with `gatt.connect()`, which needs no gesture;
   * only devices never seen this session are skipped (they still get
   * a one-click name-filtered Connect).
   */
  const reconnectGranted = useCallback(async () => {
    const granted = IS_NATIVE ? [] : await grantedDevices();
    for (const rec of store?.list() || []) {
      // The hub is the live truth — React state may lag a render, and
      // Chrome can mint a new device.id, so match on name as well.
      // Skipping here avoids a pointless re-attach (and its spinner)
      // for devices that stayed connected across navigation.
      const alreadyLive = [...hub.devices.values()].some((d) =>
        d.state !== 'DISCONNECTED' &&
        (d.link.address === rec.address ||
          (rec.name && rec.name !== 'Unknown' && d.name === rec.name)));
      if (alreadyLive || connectedAddrs.has(rec.address) || connecting === rec.address) continue;
      // Native: connect directly via MAC, or heal a web-paired record
      // by finding the device by name in a short scan.
      if (IS_NATIVE) {
        await nativeReconnect(rec);
        continue;
      }
      const dev = cachedDevice(rec.address)
        || cachedDeviceByName(rec.name)
        || granted.find((g) => g.id === rec.address || g.name === rec.name);
      if (dev) await attachBle(dev);
    }
  }, [hub, connectedAddrs, connecting, store, attachBle, nativeReconnect]);

  // On mount (and once the store exists), bring remembered devices
  // back automatically.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await store?.sync();
      if (cancelled) return;
      setPaired(store?.list() || []);
      await reconnectGranted();
    })();
    return () => { cancelled = true; };
  }, [store]); // eslint-disable-line

  /**
   * Connect a remembered device — silently via the session cache or
   * the browser grant list when possible; if neither knows the
   * device, a name-filtered picker narrows the choice to this device.
   */
  const connectRemembered = useCallback(async (rec) => {
    setConnecting(rec.address);
    setError(null);
    try {
      // Native: connect directly via MAC, or heal a web-paired record
      // by finding the device by name in a short scan.
      if (IS_NATIVE) {
        await nativeReconnect(rec);
        return;
      }
      const granted = await grantedDevices();
      const dev = cachedDevice(rec.address)
        || cachedDeviceByName(rec.name)
        || granted.find((g) => g.id === rec.address || g.name === rec.name);
      if (dev) {
        await attachBle(dev);
        return;
      }
      // Name filter narrows the picker when the device has one.
      const filters = rec.name && rec.name !== 'Unknown' ? [{ name: rec.name }] : null;
      const device = await requestDevice(OPTIONAL_SERVICES, filters);
      if (device) await attachBle(device);
    } catch (e) {
      if (e.name !== 'NotFoundError') setError(e.message || 'Connection failed');
    } finally {
      setConnecting(null);
    }
  }, [attachBle, nativeReconnect]);

  const detach = useCallback(async (address) => {
    await hub.detach(address);
  }, [hub]);

  const forget = useCallback(async (row) => {
    await detach(row.address);
    const forgotten = await store?.forget(row) || [row.address];
    // Revoke the browser-side grant for every device matching this
    // row — Chrome re-mints device.id between sessions so there can
    // be several grants under different ids for the same physical
    // device. Without this the native chooser keeps tagging the
    // device as "Paired" and auto-connect can resurrect it. (The
    // Capacitor plugin has no grant list — skipped on native.)
    if (IS_NATIVE) {
      setPaired(store?.list() || []);
      return;
    }
    try {
      const grants = await grantedDevices();
      for (const g of grants) {
        if (forgotten.includes(g.id) || (row.name && row.name !== 'Unknown' && g.name === row.name)) {
          try { await g.forget?.(); } catch (_) { /* forget() unsupported */ }
        }
      }
    } catch (_) { /* getDevices unsupported — nothing to revoke */ }
    setPaired(store?.list() || []);
  }, [detach, store]);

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
      {bleBlocker === 'insecure' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          Web Bluetooth needs a secure context — open this page over <strong>HTTPS</strong> (or on localhost)
          to connect your trainer, Zwift Click/Play and sensors.
        </div>
      )}
      {bleBlocker === 'linux-flag' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          On Linux, Chrome keeps Web Bluetooth behind a flag — enable <strong>Experimental Web Platform
          features</strong> in <code>chrome://flags</code>, restart the browser and reload this page.
        </div>
      )}
      {bleOk && !adapterReady && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          {adapterHint}
        </div>
      )}
      {bleBlocker === 'unsupported' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          Web Bluetooth is unavailable in this browser. Use <strong>Chrome or Edge over HTTPS</strong> to connect
          your trainer, Zwift Click/Play and sensors directly from the page.
        </div>
      )}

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

      {/* Inline scan results */}
      {(scanning || found.length > 0) && (
        <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Nearby devices</h2>
            {scanning && (
              <span className="flex items-center gap-1.5 text-xs font-medium text-primary-600">
                <Loader2 size={13} className="animate-spin" /> Scanning…
              </span>
            )}
          </div>
          <div className="space-y-2">
            {found.length === 0 ? (
              <div className="text-center py-6 text-gray-500 text-sm">
                Listening for advertisements — wake your trainer or press a controller button
              </div>
            ) : found.map((hit) => {
              const name = hit.device.name || 'Unknown';
              const role = classifyDevice(name, hit.device.uuids || []);
              const meta = ROLE_META[role] || ROLE_META.unknown;
              const Icon = meta.icon;
              const RssiIcon = (hit.rssi ?? -90) > -60 ? SignalHigh : (hit.rssi ?? -90) > -75 ? SignalMedium : SignalLow;
              const busy = connecting === hit.device.id;
              return (
                <div
                  key={hit.device.id}
                  className="flex items-center gap-4 p-4 rounded-xl border border-gray-200 hover:border-primary-300 transition"
                >
                  <div className={`w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 ${meta.bg}`}>
                    <Icon size={22} className={meta.color} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-gray-900 truncate">{name}</div>
                    <div className="text-xs text-gray-500 flex items-center gap-1.5">
                      {meta.label} · <RssiIcon size={13} /> {hit.rssi ?? '—'} dBm
                    </div>
                  </div>
                  {busy ? (
                    <Loader2 size={18} className="animate-spin text-primary-500" />
                  ) : (
                    <button
                      onClick={() => connectFound(hit)}
                      className="px-3 py-1.5 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition"
                    >
                      Connect
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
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
