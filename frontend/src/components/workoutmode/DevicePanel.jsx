import { useState, useEffect, useCallback, useRef } from 'react';
import { Bluetooth, Plus, Trash2, Zap, Heart, Gamepad2, Bike, ArrowRight, Loader2, Radio, SignalHigh, SignalMedium, SignalLow } from 'lucide-react';
import { WebBleLink, webBleSupported, requestDevice, grantedDevices, leScanSupported, startInlineScan, cachedDevice, cachedDeviceByName } from '../../workoutmode/transport/WebBleLink';
import { OPTIONAL_SERVICES } from '../../workoutmode/protocol/BleIds';
import { classifyDevice } from '../../workoutmode/devices/DeviceClassifier';

const ROLE_META = {
  trainer: { icon: Bike, label: 'Trainer', color: 'text-orange-600', bg: 'bg-orange-100' },
  controller: { icon: Gamepad2, label: 'Controller', color: 'text-blue-600', bg: 'bg-blue-100' },
  hr: { icon: Heart, label: 'Heart Rate', color: 'text-red-600', bg: 'bg-red-100' },
  power: { icon: Zap, label: 'Power Meter', color: 'text-yellow-600', bg: 'bg-yellow-100' },
  unknown: { icon: Radio, label: 'Device', color: 'text-gray-600', bg: 'bg-gray-100' },
};

/**
 * DevicePanel — GearLink-style device list over Web Bluetooth:
 * scan + connect, connected roster, remembered devices.
 */
const DevicePanel = ({ hub, store, riderWeightKg, onContinue }) => {
  const [devices, setDevices] = useState([]);
  const [paired, setPaired] = useState(store?.list() || []);
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState(null);
  const [error, setError] = useState(null);
  const [found, setFound] = useState([]);           // inline scan hits
  const scanRef = useRef(null);

  const bleOk = webBleSupported();
  const inlineScan = leScanSupported();

  useEffect(() => {
    const onDevices = (e) => setDevices(e.detail);
    hub.addEventListener('devices', onDevices);
    setDevices([...hub.devices.values()].map((d) => ({
      address: d.link.address, name: d.name, role: d.role, side: d.side, state: d.state,
    })));
    return () => hub.removeEventListener('devices', onDevices);
  }, [hub]);

  const connectedAddrs = new Set(devices.map((d) => d.address));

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
      link = new WebBleLink(device, manufacturerByte);
      await link.connect();
      await hub.attach(link, riderWeightKg);
      await store?.remember({
        address: device.id, name: device.name || 'Unknown',
        role: hub.devices.get(device.id)?.role || 'unknown', transport: 'webble',
      });
      setPaired(store?.list() || []);
    } catch (e) {
      setError(friendlyError(e));
      try { await link?.disconnect?.(); } catch (_) { /* link may be down */ }
    } finally {
      setConnecting(null);
    }
  }, [hub, store, riderWeightKg]);

  /** Native picker fallback — used where requestLEScan is unavailable. */
  const scanBle = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      const device = await requestDevice(OPTIONAL_SERVICES);
      if (device) await attachBle(device);
    } catch (e) {
      if (e.name !== 'NotFoundError') setError(e.message || 'Scan failed');
    } finally {
      setScanning(false);
    }
  }, [attachBle]);

  /** Inline scan — devices stream into the list, no browser picker. */
  const startScan = useCallback(async () => {
    setError(null);
    setFound([]);
    setScanning(true);
    try {
      scanRef.current = await startInlineScan(OPTIONAL_SERVICES, (hit) => {
        setFound((prev) => {
          const next = prev.filter((p) => p.device.id !== hit.device.id);
          next.push(hit);
          return next.sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999));
        });
      });
    } catch (e) {
      setScanning(false);
      setError(e.message || 'Scan failed');
    }
  }, []);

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
    const granted = await grantedDevices();
    for (const rec of store?.list() || []) {
      if (connectedAddrs.has(rec.address) || connecting === rec.address) continue;
      const dev = cachedDevice(rec.address)
        || cachedDeviceByName(rec.name)
        || granted.find((g) => g.id === rec.address || g.name === rec.name);
      if (dev) await attachBle(dev);
    }
  }, [connectedAddrs, connecting, store, attachBle]);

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
  }, [attachBle]);

  const detach = useCallback(async (address) => {
    await hub.detach(address);
  }, [hub]);

  const forget = useCallback(async (address) => {
    await detach(address);
    await store?.forget(address);
    setPaired(store?.list() || []);
  }, [detach, store]);

  const readyCount = devices.filter((d) => d.state === 'READY').length;

  const DeviceRow = ({ d, connected, showConnect }) => {
    const meta = ROLE_META[d.role] || ROLE_META.unknown;
    const Icon = meta.icon;
    const busy = connecting === d.address;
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
            <button onClick={() => detach(d.address)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition" title="Disconnect">
              <Trash2 size={16} />
            </button>
          </>
        ) : showConnect && (
          <>
            {!busy && (
              <button
                onClick={() => connectRemembered(d)}
                className="px-3 py-1.5 text-sm font-medium text-primary-600 hover:bg-primary-50 rounded-lg transition"
              >
                Connect
              </button>
            )}
            <button onClick={() => forget(d.address)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition" title="Forget">
              <Trash2 size={16} />
            </button>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {!bleOk && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          Web Bluetooth is unavailable in this browser. Use <strong>Chrome or Edge over HTTPS</strong> to connect
          your trainer, Zwift Click/Play and sensors directly from the page.
        </div>
      )}

      {/* Connected devices */}
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            <Bluetooth size={20} className="text-primary-600" /> Connected devices
          </h2>
          <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${readyCount ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
            {readyCount} active
          </span>
        </div>
        <div className="space-y-2">
          {devices.length === 0 ? (
            <div className="text-center py-8 text-gray-500 text-sm">
              <Bluetooth size={32} className="mx-auto mb-3 text-gray-300" />
              No devices connected yet — scan below to add your trainer and controllers
            </div>
          ) : devices.map((d) => (
            <DeviceRow key={d.address} d={d} connected={d.state === 'READY'} />
          ))}
        </div>

        <div className="mt-4 text-center">
          {inlineScan ? (
            <button
              onClick={scanning ? stopScan : startScan}
              disabled={!bleOk}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium transition ${
                scanning
                  ? 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                  : 'bg-primary-600 hover:bg-primary-700 disabled:bg-gray-200 disabled:text-gray-400 text-white'
              }`}
            >
              {scanning ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              {scanning ? 'Stop scan' : 'Scan for devices'}
            </button>
          ) : (
            <button
              onClick={scanBle}
              disabled={scanning || !bleOk}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-lg font-medium transition"
            >
              {scanning ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              {scanning ? 'Pick a device…' : 'Scan for devices'}
            </button>
          )}
          {!inlineScan && bleOk && (
            <p className="mt-2 text-[11px] text-gray-400">
              Enable{' '}
              <code className="bg-gray-100 px-1 rounded">chrome://flags/#enable-experimental-web-platform-features</code>{' '}
              for inline scanning and silent reconnect
            </p>
          )}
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

      {/* Remembered devices */}
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Remembered devices</h2>
        <div className="space-y-2">
          {paired.length === 0 ? (
            <div className="text-center py-4 text-gray-500 text-sm">Nothing remembered yet — connected devices are saved automatically</div>
          ) : paired.map((d) => (
            <DeviceRow
              key={d.address}
              d={d}
              connected={devices.some((x) => x.address === d.address && x.state === 'READY')}
              showConnect={!connectedAddrs.has(d.address)}
            />
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>
      )}

      <div className="text-center">
        <button
          onClick={onContinue}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-semibold transition shadow-sm"
        >
          Continue to workouts <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
};

export default DevicePanel;
