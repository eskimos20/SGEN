/**
 * Classifies a connected device into its Workout Mode role from
 * advertised name + discovered services.
 *
 * Roles: 'trainer' | 'controller' | 'hr' | 'power' | 'unknown'
 *
 * Port of GearLink BleTransport.classify — order matters: a device is
 * a controller ONLY when it carries no trainer services, because many
 * trainers (Zwift Hub et al.) also advertise the fc82 hub service.
 */

import { BleIds } from '../protocol/BleIds.js';

const CONTROLLER_NAMES = ['ZWIFT CLICK', 'ZWIFT PLAY', 'ZWIFT RIDE'];
const TRAINER_NAMES = ['TACX', 'KICKR', 'WAHOO', 'NEO', 'ZWIFT HUB'];
const HR_HINTS = ['HRM', 'HEART', 'POLAR', 'WAHOO TICKR', 'GARMIN HRM', 'TICKR'];
const POWER_HINTS = ['ASSIOMA', 'STAGES', 'QUARQ', 'FAVERO', 'POWER2MAX', 'P2M', 'VECTOR', 'RALLY'];

/**
 * GearLink isClick: never true for devices that can be ridden — FTMS
 * or CPS present means trainer/power meter even when a Zwift service
 * or name is also present.
 */
function isController(uuids, name) {
  if (uuids.has(BleIds.FTMS_SERVICE) || uuids.has(BleIds.CPS_SERVICE)) return false;
  if (uuids.has(BleIds.ZWIFT_SERVICE) || uuids.has(BleIds.ZWIFT_RIDE_SERVICE)) return true;
  return CONTROLLER_NAMES.some((p) => name.includes(p)) ||
    (name.includes('ZWIFT') && !name.includes('HUB'));
}

export function classifyDevice(name, serviceUuids) {
  const n = (name || '').toUpperCase();
  const u = new Set(serviceUuids.map((s) => s.toLowerCase()));

  if (isController(u, n)) return 'controller';

  // Trainers — FTMS, or a known vendor control service, or a known name.
  if (u.has(BleIds.FTMS_SERVICE) ||
      u.has(BleIds.TACX_UART_SERVICE) || u.has(BleIds.WAHOO_SERVICE) ||
      u.has(BleIds.ELITE_SERVICE) || u.has(BleIds.BKOOL_SERVICE) ||
      TRAINER_NAMES.some((p) => n.includes(p))) {
    return 'trainer';
  }

  // Dedicated power meters report over CPS.
  if (u.has(BleIds.CPS_SERVICE) || POWER_HINTS.some((p) => n.includes(p))) return 'power';

  // Dedicated heart-rate sensors.
  if (u.has(BleIds.HR_SERVICE) || HR_HINTS.some((p) => n.includes(p))) return 'hr';

  return 'unknown';
}
