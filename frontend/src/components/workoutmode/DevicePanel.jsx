import { useState, useEffect, useCallback } from 'react';
import { Bluetooth, Wifi, Plus, Trash2, RefreshCw, Zap, Heart, Gamepad2, Bike, ArrowRight, Loader2 } from 'lucide-react';
import { WebBleLink, webBleSupported, requestDevice, grantedDevices } from '../../workoutmode/transport/WebBleLink';
import { OPTIONAL_SERVICES } from '../../workoutmode/protocol/BleIds';
import { wsScan, GearLinkWsLink } from '../../workoutmode/transport/GearLinkWsLink';

const ROLE_META = {
  trainer: { icon: Bike, label: 'Trainer', color: 'text-orange-400' },
  controller: { icon: Gamepad2, label: 'Controller', color: 'text-blue-400' },
  hr: { icon: Heart, label: 'Heart Rate', color: 'text-red-400' },
  power: { icon: Zap, label: 'Power Meter', color: 'text-yellow-400' },
  unknown: { icon: Bluetooth, label: 'Device', color: 'text-gray-400' },
};

/**
 * DevicePanel — GearLink-style device list: remembered devices,
 * transport picker (Bluetooth / GearLink bridge), scan + connect.
 */
const DevicePanel = ({ hub, store, riderWeightKg, onContinue }) => {
  const [transport, setTransport] = useState('webble'); // 'webble' | 'gearlink'
  const [devices, setDevices] = useState([]);           // hub roster
  const [paired, setPaired] = useState(store.list());
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState(null);   // address being attached
  const [error, setError] = useState(null);
  const [bridgeUrl, setBridgeUrl] = useState(() => localStorage.getItem('sgen.workoutmode.bridge') || 'ws://192.168.1.100:8710');
  const [bridgeDevices, setBridgeDevices] = useState([]);

  const bleOk = webBleSupported();

  useEffect(() => {
    const onDevices = (e) => setDevices(e.detail);
    hub.addEventListener('devices', onDevices);
    return () => hub.removeEventListener('devices', onDevices);
  }, [hub]);

  const connectedAddrs = new Set(devices.map((d) => d.address));

  // ── Web Bluetooth path ──────────────────────────────────────────

  /** Re-attach previously granted devices (no picker needed). */
  const reconnectGranted = useCallback(async () => {
    const granted = await grantedDevices();
    for (const rec of paired) {
      const dev = granted.find((g) => g.id === rec.address);
      if (dev && !connectedAddrs.has(dev.id)) await attachBle(dev);
    }
  }, [paired, connectedAddrs]);

  const attachBle = useCallback(async (device) => {
    setConnecting(device.id);
    setError(null);
    try {
      const link = new WebBleLink(device);
      await link.connect();
      await hub.attach(link, riderWeightKg);
      await store.remember({
        address: device.id, name: device.name || 'Unknown',
        role: hub.devices.get(device.id)?.role || 'unknown', transport: 'webble',
      });
      setPaired(store.list());
    } catch (e) {
      setError(e.message || 'Connection failed');
    } finally {
      setConnecting(null);
    }
  }, [hub, store, riderWeightKg]);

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

  // ── GearLink bridge path ────────────────────────────────────────

  const scanBridge = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      const { ws, devices: found } = await wsScan(bridgeUrl);
      setBridgeDevices(found);
      localStorage.setItem('sgen.workoutmode.bridge', bridgeUrl);
      if (!found.length) setError('No devices found via GearLink bridge');
      // Keep the socket for subsequent attaches — stored on the hub.
      if (ws) hub.bridgeWs = ws;
    } catch (e) {
      setError(e.message);
    } finally {
      setScanning(false);
    }
  }, [bridgeUrl, hub]);

  const attachBridge = useCallback(async (dev) => {
    setConnecting(dev.address);
    setError(null);
    try {
      if (!hub.bridgeWs) throw new Error('Bridge disconnected — scan again');
      const link = new GearLinkWsLink(hub.bridgeWs, dev);
      await link.connect();
      // Wait briefly for the daemon's READY state.
      await new Promise((r) => setTimeout(r, 800));
      await hub.attach(link, riderWeightKg);
      await store.remember({ address: dev.address, name: dev.name, role: dev.role || 'unknown', transport: 'dircon' });
      setPaired(store.list());
    } catch (e) {
      setError(e.message || 'Connection failed');
    } finally {
      setConnecting(null);
    }
  }, [hub, store, riderWeightKg]);

  const detach = useCallback(async (address) => {
    await hub.detach(address);
    setDevices([...hub.devices.values()].map((d) => ({ address: d.link.address, name: d.name, role: d.role, state: 'DISCONNECTED' })));
  }, [hub]);

  const forget = useCallback(async (address) => {
    await detach(address);
    await store.forget(address);
    setPaired(store.list());
  }, [detach, store]);

  const attached = (address) => devices.find((d) => d.address === address && d.state === 'READY');

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-1">Workout Mode</h1>
        <p className="text-gray-400">Connect your trainer and controllers, then pick a workout</p>
      </div>

      {/* Transport picker */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setTransport('webble')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition ${
            transport === 'webble'
              ? 'bg-blue-600 border-blue-500 text-white'
              : 'bg-gray-900 border-gray-700 text-gray-400 hover:border-gray-500'
          }`}
        >
          <Bluetooth size={18} /> Bluetooth
        </button>
        <button
          onClick={() => setTransport('gearlink')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition ${
            transport === 'gearlink'
              ? 'bg-blue-600 border-blue-500 text-white'
              : 'bg-gray-900 border-gray-700 text-gray-400 hover:border-gray-500'
          }`}
        >
          <Wifi size={18} /> GearLink / WiFi
        </button>
      </div>

      {transport === 'webble' && !bleOk && (
        <div className="bg-yellow-900/30 border border-yellow-700 rounded-lg p-4 mb-6 text-yellow-200 text-sm">
          Web Bluetooth is not available in this browser — use Chrome or Edge over HTTPS,
          or connect through the GearLink bridge instead.
        </div>
      )}

      {/* Connected devices */}
      <div className="bg-gray-900 rounded-xl border border-gray-800 mb-6">
        <div className="px-5 py-3 border-b border-gray-800 flex items-center justify-between">
          <h2 className="font-semibold text-gray-200">Connected devices</h2>
          <span className="text-xs text-gray-500">{devices.filter((d) => d.state === 'READY').length} active</span>
        </div>
        <div className="divide-y divide-gray-800">
          {devices.length === 0 && (
            <div className="px-5 py-8 text-center text-gray-500 text-sm">
              No devices connected — scan below to add one
            </div>
          )}
          {devices.map((d) => {
            const meta = ROLE_META[d.role] || ROLE_META.unknown;
            const Icon = meta.icon;
            return (
              <div key={d.address} className="px-5 py-4 flex items-center gap-4">
                <Icon size={22} className={meta.color} />
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{d.name}</div>
                  <div className="text-xs text-gray-500">
                    {meta.label}{d.side ? ` · ${d.side === 'LEFT' ? 'Left' : 'Right'}` : ''}
                    {d.state !== 'READY' && ' · disconnected'}
                  </div>
                </div>
                <button onClick={() => detach(d.address)} className="text-gray-500 hover:text-red-400 transition" title="Disconnect">
                  <Trash2 size={16} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Remembered devices */}
      <div className="bg-gray-900 rounded-xl border border-gray-800 mb-6">
        <div className="px-5 py-3 border-b border-gray-800">
          <h2 className="font-semibold text-gray-200">Remembered devices</h2>
        </div>
        <div className="divide-y divide-gray-800">
          {paired.length === 0 && (
            <div className="px-5 py-6 text-center text-gray-500 text-sm">No remembered devices</div>
          )}
          {paired.map((d) => {
            const meta = ROLE_META[d.role] || ROLE_META.unknown;
            const Icon = meta.icon;
            const isConnected = !!attached(d.address);
            return (
              <div key={d.address} className="px-5 py-4 flex items-center gap-4">
                <Icon size={22} className={isConnected ? meta.color : 'text-gray-600'} />
                <div className="flex-1 min-w-0">
                  <div className={`font-medium truncate ${isConnected ? '' : 'text-gray-500'}`}>{d.name}</div>
                  <div className="text-xs text-gray-600">{meta.label} · {d.transport === 'webble' ? 'Bluetooth' : 'GearLink'}</div>
                </div>
                {connecting === d.address ? (
                  <Loader2 size={18} className="animate-spin text-blue-400" />
                ) : !isConnected && (
                  <button
                    onClick={() => d.transport === 'webble' ? reconnectGranted() : attachBridge({ address: d.address, name: d.name, services: d.services })}
                    className="text-blue-400 hover:text-blue-300 text-sm"
                  >
                    Connect
                  </button>
                )}
                <button onClick={() => forget(d.address)} className="text-gray-600 hover:text-red-400 transition" title="Forget">
                  <Trash2 size={16} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Scan */}
      {transport === 'webble' ? (
        <button
          onClick={scanBle}
          disabled={scanning || !bleOk}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-800 disabled:text-gray-600 rounded-xl font-medium transition mb-4"
        >
          {scanning ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
          {scanning ? 'Choose device…' : 'Add Bluetooth device'}
        </button>
      ) : (
        <div className="mb-4">
          <div className="flex gap-2 mb-3">
            <input
              value={bridgeUrl}
              onChange={(e) => setBridgeUrl(e.target.value)}
              placeholder="ws://192.168.1.x:8710"
              className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            />
            <button
              onClick={scanBridge}
              disabled={scanning}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-800 rounded-lg font-medium transition"
            >
              {scanning ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Scan
            </button>
          </div>
          {bridgeDevices.length > 0 && (
            <div className="bg-gray-900 rounded-xl border border-gray-800 divide-y divide-gray-800">
              {bridgeDevices.map((d) => (
                <button
                  key={d.address}
                  onClick={() => attachBridge(d)}
                  className="w-full px-5 py-4 flex items-center gap-4 hover:bg-gray-800/50 transition text-left"
                >
                  <Wifi size={20} className="text-blue-400" />
                  <div className="flex-1">
                    <div className="font-medium">{d.name}</div>
                    <div className="text-xs text-gray-500">{d.transport === 'dircon' ? 'DirCon' : 'BLE'} via GearLink</div>
                  </div>
                  {connecting === d.address && <Loader2 size={16} className="animate-spin text-blue-400" />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="bg-red-900/30 border border-red-800 rounded-lg p-3 mb-6 text-red-300 text-sm">{error}</div>
      )}

      <button
        onClick={onContinue}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-green-600 hover:bg-green-500 rounded-xl font-semibold transition"
      >
        Continue to workouts <ArrowRight size={18} />
      </button>
    </div>
  );
};

export default DevicePanel;
