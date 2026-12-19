/**
 * Picks the right Trainer driver for a connected device. Detection
 * prefers vendor-specific evidence (service UUIDs) over advertised
 * names, falling back to the standard-profile driver when nothing
 * proprietary is found.
 * Port of GearLink TrainerFactory.kt.
 */
import { BleIds } from '../protocol/BleIds.js';
import { GenericFtmsTrainer } from './GenericFtmsTrainer.js';
import { WahooKickrTrainer } from './WahooKickrTrainer.js';
import { TacxNeoTrainer } from './TacxNeoTrainer.js';
import { Trainer, ControlKind } from './Trainer.js';

/** Telemetry-less placeholder for devices we cannot drive. */
class UnsupportedTrainer extends Trainer {
  constructor(link) { super(); this.link = link; }
  get name() { return this.link.name; }
  get controlKind() { return ControlKind.NONE; }
  async init() {}
  async sendControl() { throw new Error('Unsupported trainer — no control channel'); }
}

export const TrainerKind = Object.freeze({
  WAHOO: 'WAHOO', ELITE_STAGES: 'ELITE_STAGES', CYCLEOPS: 'CYCLEOPS',
  TECHNOGYM: 'TECHNOGYM', BKOOL: 'BKOOL', KINETIC: 'KINETIC', XCX: 'XCX',
  TACX_NEO: 'TACX_NEO', PROFORM: 'PROFORM', GENERIC_FTMS: 'GENERIC_FTMS',
  UNSUPPORTED: 'UNSUPPORTED',
});

const isTacxNeoName = (n) =>
  (n.startsWith('TACX ') && !n.startsWith('TACX SATORI')) ||
  n.startsWith('THINK X') || n.startsWith('THINK-') || n.startsWith('THINK_') ||
  n.startsWith('53997-') || n.startsWith('NOZA-ONE ') || n.startsWith('VANRYSEL-HT');

const isBkoolName = (n) =>
  n.startsWith('BKOOLSMARTPRO') || n.startsWith('BKOOLFBIKE') || n.startsWith('BKOOLFITNESSBIKE');

const isKineticName = (n) => n.startsWith('KINETIC');

const isXcxName = (n) =>
  n.startsWith('XCX') || n.startsWith('THINKRIDER') || n.startsWith('XB-C13');

const isProformName = (n) =>
  n.startsWith('I_EB') || n.startsWith('I_SB') || n.startsWith('PROFORM') ||
  n.startsWith('NORDICTRACK') || n.includes('_IFIT_BIKE');

const GENERIC_PREFIXES = [
  'ELITE ', 'WATTBIKE', 'SCHWINN ', 'BOWFLEX ', 'TACX SATORI', 'STAGES BIKE',
  'STAGES SB', 'SARIS ', 'CYCLOPS ', 'SPORTSTECH ', 'FLYWHEEL ', 'MOK ',
  'INRIDE ', 'ROBX', 'ORLAUF ARES', 'SPEEDMAGPRO', 'SMARTBIKE-',
  'TX-500MB IRON', 'D500V2', 'FBIKE-HEAVY-PRO', 'NEO BIKE PLUS', 'DMASUN-',
  'FIT-BK-', 'VFSPINBIKE', 'RIVO COG', 'RAVE', 'TOPUTURE', 'BESP-', 'FS-YK-',
  'T600E_', 'SPEEDBIKE S2', 'B56-', 'ZUMO', 'XS08-', 'B94', 'NERO', 'D2RIDE',
  'DIRETO X', 'MERACH-', 'USDC-', 'RCR-', 'SMB1', 'UBIKE FTMS', 'INCONDI',
  'YPBM', 'GLT', 'PM5',
];

const isGenericFtmsBikeName = (n) =>
  GENERIC_PREFIXES.some((p) => n.startsWith(p)) || (n.length === 11 && n.startsWith('L-'));

/**
 * Classify without instantiating — pure function for tests/UI badges.
 */
export function classify(name, serviceUuids, hasWahooControl) {
  const n = (name || '').toUpperCase();
  const u = new Set(serviceUuids);

  const hasElite = u.has(BleIds.ELITE_SERVICE);
  const hasCycleOps = u.has(BleIds.CYCLEOPS_SERVICE);
  const hasTechnogym = u.has(BleIds.TECHNOGYM_SERVICE);
  const hasBkool = u.has(BleIds.BKOOL_SERVICE);
  const hasKinetic = u.has(BleIds.KINETIC_SERVICE);
  const hasFtms = u.has(BleIds.FTMS_SERVICE);
  const hasCps = u.has(BleIds.CPS_SERVICE);

  // Vendor services first — a trainer can advertise FTMS yet still
  // need its own protocol for control to work properly.
  if (hasWahooControl) return TrainerKind.WAHOO;
  if (hasElite) return TrainerKind.ELITE_STAGES;
  if (hasCycleOps) return TrainerKind.CYCLEOPS;
  if (hasTechnogym) return TrainerKind.TECHNOGYM;
  if (hasBkool || isBkoolName(n)) return TrainerKind.BKOOL;
  if (hasKinetic || isKineticName(n)) return TrainerKind.KINETIC;
  if (isXcxName(n)) return TrainerKind.XCX;
  if (isTacxNeoName(n)) return TrainerKind.TACX_NEO;
  if (isProformName(n)) return TrainerKind.PROFORM;

  // Recognised FTMS-only brands, then any device with a standard
  // fitness service at all.
  if (isGenericFtmsBikeName(n) && (hasFtms || hasCps)) return TrainerKind.GENERIC_FTMS;
  if (hasFtms || hasCps) return TrainerKind.GENERIC_FTMS;
  return TrainerKind.UNSUPPORTED;
}

/**
 * Instantiate the driver. Kinds without a ported driver yet fall back
 * to GenericFtmsTrainer — most of those units also advertise FTMS.
 */
export function createTrainer(link, riderWeightKg = () => 75) {
  const hasWahooControl = link.hasCharacteristic(BleIds.WAHOO_SERVICE, BleIds.WAHOO_CONTROL);
  const kind = classify(link.name, link.serviceUuids(), hasWahooControl);
  switch (kind) {
    case TrainerKind.WAHOO: return new WahooKickrTrainer(link, riderWeightKg);
    case TrainerKind.TACX_NEO: return new TacxNeoTrainer(link, riderWeightKg);
    case TrainerKind.UNSUPPORTED:
      return new UnsupportedTrainer(link);
    default:
      // ELITE_STAGES/CYCLEOPS/TECHNOGYM/BKOOL/KINETIC/XCX/PROFORM —
      // vendor drivers to be ported; most of these units still accept
      // standard FTMS control, so the generic driver gets a shot first.
      return new GenericFtmsTrainer(link);
  }
}
