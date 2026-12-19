/**
 * Classifies a connected device into its Workout Mode role from
 * advertised name + discovered services.
 *
 * Roles: 'trainer' | 'controller' | 'hr' | 'power' | 'unknown'
 */
import { BleIds } from '../protocol/BleIds.js';

const CONTROLLER_NAMES = ['ZWIFT CLICK', 'ZWIFT PLAY', 'ZWIFT RIDE', 'CLICK', 'PLAY'];
const HR_HINTS = ['HRM', 'HEART', 'POLAR', 'WAHOO TICKR', 'GARMIN HRM', 'TICKR'];
const POWER_HINTS = ['ASSIOMA', 'STAGES', 'QUARQ', 'FAVERO', 'POWER2MAX', 'P2M', 'VECTOR', 'RALLY'];

export function classifyDevice(name, serviceUuids) {
  const n = (name || '').toUpperCase();
  const u = new Set(serviceUuids.map((s) => s.toLowerCase()));

  // Controllers — Zwift service or name pattern.
  if (u.has(BleIds.ZWIFT_SERVICE) || u.has(BleIds.ZWIFT_RIDE_SERVICE) ||
      CONTROLLER_NAMES.some((p) => n.includes(p))) {
    return 'controller';
  }
  // Trainers — anything with FTMS, CPS, or a known vendor control svc.
  if (u.has(BleIds.FTMS_SERVICE) || u.has(BleIds.CPS_SERVICE) ||
      u.has(BleIds.TACX_UART_SERVICE) || u.has(BleIds.WAHOO_SERVICE) ||
      u.has(BleIds.ELITE_SERVICE) || u.has(BleIds.BKOOL_SERVICE)) {
    return 'trainer';
  }
  // Dedicated heart-rate sensors.
  if (u.has(BleIds.HR_SERVICE) || HR_HINTS.some((p) => n.includes(p))) {
    return 'hr';
  }
  if (POWER_HINTS.some((p) => n.includes(p))) return 'power';
  return 'unknown';
}
