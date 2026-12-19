/**
 * Per-model workarounds for generic FTMS bikes — many budget trainers
 * advertise FTMS but silently ignore the simulation and ERG opcodes,
 * so control writes must be remapped onto plain resistance levels.
 *
 * Direct port of GearLink FtmsQuirks.kt + PowerTable.
 */
import { ResistanceEncoding } from '../protocol/FtmsCodec.js';

export class FtmsQuirk {
  constructor({ maxResistance = 100, resistanceLevelOnly = false,
                ergSupported = true, resistanceEncoding = ResistanceEncoding.SPEC_U8 } = {}) {
    this.maxResistance = maxResistance;
    this.resistanceLevelOnly = resistanceLevelOnly;
    this.ergSupported = ergSupported;
    this.resistanceEncoding = resistanceEncoding;
  }
}

/** Looks up a model quirk by advertised name; default = spec FTMS. */
export function quirkFor(name) {
  const n = (name || '').toUpperCase();
  const { RAW_U8, TIMES10_U8, TIMES10_U16 } = ResistanceEncoding;

  if (n.startsWith('SUITO')) return new FtmsQuirk({ maxResistance: 16 });
  if (n.startsWith('MAGNUS ')) return new FtmsQuirk({ resistanceLevelOnly: true, resistanceEncoding: RAW_U8 });
  if (n.startsWith('DU30-')) return new FtmsQuirk({ maxResistance: 32 });
  if (n.startsWith('DOMYOS')) return new FtmsQuirk({ maxResistance: 32, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: RAW_U8 });
  if (n.startsWith('JFBK5.0') || n.startsWith('JFBK7.0')) return new FtmsQuirk({ resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: TIMES10_U16 });
  if (n.startsWith('SPAX-BK-')) return new FtmsQuirk({ resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: RAW_U8 });
  if (n.startsWith('SL010-')) return new FtmsQuirk({ maxResistance: 25, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: TIMES10_U8 });
  if (n.startsWith('REEBOK')) return new FtmsQuirk({ maxResistance: 32, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: RAW_U8 });
  if (n.startsWith('RAVE')) return new FtmsQuirk({ maxResistance: 32, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: TIMES10_U16 });
  if (n.startsWith('FIT-BK-')) return new FtmsQuirk({ ergSupported: false, resistanceEncoding: TIMES10_U16 });
  if (n.startsWith('EXPERT-SX9')) return new FtmsQuirk({ ergSupported: false });
  if (n.startsWith('WLT8828')) return new FtmsQuirk({ maxResistance: 32, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: RAW_U8 });
  if (n.startsWith('MRK-S28-')) return new FtmsQuirk({ resistanceLevelOnly: true, resistanceEncoding: TIMES10_U16 });
  if (n.startsWith('MRK-S36C-')) return new FtmsQuirk({ resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: TIMES10_U8 });
  if (n.startsWith('YPBM') && n.length === 10) return new FtmsQuirk({ maxResistance: 32, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: TIMES10_U16 });
  if (n.startsWith('TOPUTURE TEB5')) return new FtmsQuirk({ maxResistance: 32, ergSupported: false, resistanceEncoding: RAW_U8 });
  if (n.startsWith('SPORT01')) return new FtmsQuirk({ maxResistance: 10, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: RAW_U8 });
  if (n.startsWith('MOKFITNESS-')) return new FtmsQuirk({ maxResistance: 32, ergSupported: false, resistanceEncoding: RAW_U8 });
  if (n.startsWith('TX-500MB IRON')) return new FtmsQuirk({ resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: RAW_U8 });
  if (n.startsWith('SMARTBIKE-') && n.length === 13 && /^\d{3}$/.test(n.slice(10))) {
    return new FtmsQuirk({ resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: RAW_U8 });
  }
  if (n.startsWith('FS-YK-')) return new FtmsQuirk({ maxResistance: 24, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: TIMES10_U16 });
  if (n === 'S18') return new FtmsQuirk({ maxResistance: 24 });
  if (n.startsWith('SPEEDRACEX')) return new FtmsQuirk({ maxResistance: 32, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: TIMES10_U16 });
  if (n.startsWith('USDC-D700-')) return new FtmsQuirk({ resistanceLevelOnly: true, resistanceEncoding: TIMES10_U16 });
  if (n.startsWith('WLT-BK-')) return new FtmsQuirk({ maxResistance: 24, resistanceEncoding: TIMES10_U8 });
  if (n.startsWith('ICONSOLE+')) return new FtmsQuirk({ maxResistance: 24, resistanceLevelOnly: true, ergSupported: false, resistanceEncoding: RAW_U8 });
  if (n.toLowerCase() === 'tunturi e50-168') return new FtmsQuirk({ maxResistance: 48, resistanceLevelOnly: true, resistanceEncoding: TIMES10_U16 });
  return new FtmsQuirk();
}

/**
 * Watts estimate for trainers that report a resistance level but no
 * power — measured calibration row (32 levels at 80 rpm), scaled with
 * cadence by P ∝ rpm^1.1.
 */
const WATTS_AT_80 = [
  115, 124, 132, 140, 149, 157, 165, 173, 181, 190,
  198, 206, 214, 222, 232, 240, 248, 256, 264, 275,
  283, 291, 299, 307, 316, 324, 333, 341, 349, 363,
  378, 382,
];
const REF_RPM = 80;
const REF_LEVELS = 32;

export function estimatePower(level, maxResistance, cadenceRpm) {
  if (level <= 0 || cadenceRpm <= 0) return 0;
  const idx = Math.max(1, Math.min(REF_LEVELS, Math.round((level / maxResistance) * REF_LEVELS)));
  const base = WATTS_AT_80[idx - 1];
  return Math.round(base * Math.pow(cadenceRpm / REF_RPM, 1.1));
}
