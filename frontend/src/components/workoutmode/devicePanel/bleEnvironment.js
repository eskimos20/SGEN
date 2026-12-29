import { webBleSupported } from '../../../workoutmode/transport/WebBleLink';
import { nativeBleSupported } from '../../../workoutmode/transport/CapacitorBleLink';

/** On the native app BLE goes through the Capacitor plugin — Web
 *  Bluetooth doesn't exist inside the WebView. */
export const IS_NATIVE = nativeBleSupported();

// Android deviceIds are MACs — anything else (e.g. a Chrome-minted
// id synced from a web pairing) is rejected by the plugin with
// "invalid device id" and can never connect natively.
export const MAC_RE = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;

/** Why navigator.bluetooth is missing — pick the hint that matches
 *  the actual blocker instead of blaming the browser:
 *   - insecure context (http:// on a LAN) hides the API entirely
 *   - on Linux every Chromium build gates Web Bluetooth behind the
 *     Experimental Web Platform features flag */
export function bleBlocker() {
  if (IS_NATIVE || webBleSupported()) return null;
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'insecure';
  const ua = navigator.userAgent || '';
  const platform = navigator.userAgentData?.platform || ua;
  if (/linux/i.test(platform) && !/android/i.test(ua)) return 'linux-flag';
  return 'unsupported';
}

// OS the adapter hint should target — userAgentData.platform is the
// reliable signal, with the UA string as fallback.
export function detectOs() {
  const ua = navigator.userAgent || '';
  const platform = navigator.userAgentData?.platform || ua;
  if (/android/i.test(ua)) return 'android';
  if (/windows/i.test(platform)) return 'windows';
  if (/mac/i.test(platform)) return 'macos';
  if (/linux/i.test(platform)) return 'linux';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  return 'other';
}

const ADAPTER_HINTS = {
  windows: 'Chrome can\'t see a Bluetooth adapter. On Windows, check Settings → Bluetooth & devices AND Settings → Privacy & security → Bluetooth → "Let apps access Bluetooth" / "Let desktop apps access Bluetooth" — Chrome is blocked as a desktop app when those are off. Then restart Chrome completely. Chrome\'s view: chrome://bluetooth-internals.',
  macos: 'Chrome can\'t see a Bluetooth adapter. Turn Bluetooth on and allow the browser in System Settings → Privacy & Security → Bluetooth, then restart the browser. If it\'s on, try Scan anyway.',
  linux: 'No Bluetooth adapter found — turn Bluetooth on and make sure BlueZ is running, then reload.',
  android: 'Turn Bluetooth on in system settings, then reload.',
  ios: 'Turn Bluetooth on in system settings, then reload.',
  other: 'No Bluetooth adapter found — turn Bluetooth on, then reload.',
};

export function adapterHint() {
  return ADAPTER_HINTS[detectOs()];
}

/** Chrome's "no longer in range" almost always means the device is
 *  busy — BLE devices accept only one central connection. */
export function friendlyError(e) {
  const msg = e?.message || '';
  if (msg.includes('range') || e?.name === 'NetworkError') {
    return 'Could not connect — the device may already be connected to another app (Zwift, Garmin Connect, a phone) or browser tab. Disconnect it there and try again.';
  }
  return msg || 'Connection failed';
}
