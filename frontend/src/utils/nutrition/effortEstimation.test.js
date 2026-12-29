import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateKcalFromPower,
  estimateKcalFromMET,
  zoneToIntensityPercent,
  estimateSubstrateOxidation
} from './effortEstimation.js';

test('estimateKcalFromPower scales with ftp, intensity and duration', () => {
  // 250W ftp at 80% = 200W avg for 60min = 720 kJ mechanical → 720/0.25/4.184 ≈ 688 kcal
  const kcal = estimateKcalFromPower(250, 80, 60);
  assert.equal(kcal, 688);
  assert.equal(estimateKcalFromPower(0, 80, 60), 0);
  assert.equal(estimateKcalFromPower(250, 80, 0), 0);
});

test('estimateKcalFromMET uses met * kg * hours', () => {
  // moderate default MET — pin the contract, not the constant
  const kcal = estimateKcalFromMET(75, 'moderate', 60);
  assert.ok(kcal > 300 && kcal < 900, `implausible kcal ${kcal}`);
  const custom = estimateKcalFromMET(75, 'moderate', 60, 10);
  assert.equal(custom, 750, 'override MET wins: 10 * 75 * 1h');
  assert.equal(estimateKcalFromMET(0, 'moderate', 60), 0);
});

test('zoneToIntensityPercent maps the 0-1 slider onto 50-115% FTP', () => {
  assert.equal(zoneToIntensityPercent(0), 50);
  assert.equal(zoneToIntensityPercent(1), 115);
  assert.equal(zoneToIntensityPercent(0.5), 83);
  assert.equal(zoneToIntensityPercent(null), 50, 'null clamps to the floor');
  assert.equal(zoneToIntensityPercent(2), 115, 'out-of-range clamps to the ceiling');
});

test('estimateSubstrateOxidation burns more carbs as intensity rises', () => {
  const easy = estimateSubstrateOxidation(500, 55);
  const hard = estimateSubstrateOxidation(500, 110);
  assert.ok(hard.carbPercent > easy.carbPercent);
  assert.equal(easy.carbPercent + easy.fatPercent, 100);
  assert.equal(hard.carbKcal + hard.fatKcal, 500);
});

test('estimateSubstrateOxidation clamps within physiological bounds', () => {
  const extreme = estimateSubstrateOxidation(500, 200);
  assert.ok(extreme.carbPercent <= 95);
  assert.ok(extreme.carbPercent >= 30);
});

test('estimateSubstrateOxidation falls back to effort levels then moderate', () => {
  assert.equal(estimateSubstrateOxidation(500, null, 'light').carbPercent, 45);
  assert.equal(estimateSubstrateOxidation(500, null, 'hard').carbPercent, 80);
  assert.equal(estimateSubstrateOxidation(500, null, null).carbPercent, 60);
  assert.equal(estimateSubstrateOxidation(0, 70), null, 'no workout — no substrate');
});
