import { useState, useEffect, useCallback, useRef } from 'react';
import { WebBleLink, webBleSupported, requestDevice, grantedDevices, leScanSupported, startInlineScan, cachedDevice, cachedDeviceByName } from '../../../workoutmode/transport/WebBleLink';
import { CapacitorBleLink, startNativeScan } from '../../../workoutmode/transport/CapacitorBleLink';
import { OPTIONAL_SERVICES } from '../../../workoutmode/protocol/BleIds';
import { IS_NATIVE, MAC_RE, friendlyError } from './bleEnvironment';

/**
 * The panel's connection state machine: scan, attach, reconnect and
 * forget, plus the adapter-availability watch. Everything BLE that is
 * not rendering lives here so the panel itself only composes views.
 */
export function useDeviceConnections({ hub, store, riderWeightKg }) {
  const [devices, setDevices] = useState([]);
  const [paired, setPaired] = useState(store?.list() || []);
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState(null);
  const [error, setError] = useState(null);
  const [found, setFound] = useState([]);
  const [adapterReady, setAdapterReady] = useState(true);
  const scanRef = useRef(null);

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

  return {
    devices, paired, scanning, connecting, error, found, adapterReady,
    scanBle, startScan, stopScan, connectFound, connectRemembered, forget,
  };
}
