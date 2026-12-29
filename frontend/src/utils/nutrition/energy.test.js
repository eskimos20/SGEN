import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActivityKcal,
  joulesToKcal,
  workKjToKcal,
  calculateBMR,
  calculateTDEE,
  estimateActivityLevel,
  normalizeHeightToCm
} from './energy.js';

test('getActivityKcal prefers the direct calories field', () => {
  assert.equal(getActivityKcal({ calories: 812, icu_joules: 3000000 }), 812);
});

test('getActivityKcal converts joules at 25% efficiency as fallback', () => {
  // 1000 kJ mechanical = 1,000,000 J / 0.25 / 4184 ≈ 956 kcal
  assert.equal(getActivityKcal({ icu_joules: 1000000 }), 956);
  assert.equal(getActivityKcal({}), 0);
  assert.equal(getActivityKcal(null), 0);
});

test('joulesToKcal and workKjToKcal agree on the same energy', () => {
  // 500 kJ = 500,000 J — both paths must give the same kcal.
  assert.equal(joulesToKcal(500000), workKjToKcal(500));
  assert.equal(joulesToKcal(0), 0);
  assert.equal(workKjToKcal(null), 0);
});

test('calculateBMR follows Mifflin-St Jeor', () => {
  // male: 10*80 + 6.25*180 - 5*40 + 5 = 800 + 1125 - 200 + 5 = 1730
  assert.equal(calculateBMR(80, 180, 40, 'male'), 1730);
  // female: base - 161 → 1725 - 161 = 1564
  assert.equal(calculateBMR(80, 180, 40, 'female'), 1564);
  assert.equal(calculateBMR(0, 180, 40, 'male'), 0, 'missing input yields 0');
});

test('calculateTDEE applies the activity factor', () => {
  assert.equal(calculateTDEE(1000, 'sedentary'), 1200);
  assert.equal(calculateTDEE(1000, 'moderate'), 1550);
  assert.equal(calculateTDEE(1000, 'unknown-key'), 1550, 'unknown keys fall back to moderate');
  assert.equal(calculateTDEE(0, 'moderate'), 0);
});

test('estimateActivityLevel buckets weekly hours', () => {
  assert.equal(estimateActivityLevel(0), 'sedentary');
  assert.equal(estimateActivityLevel(2), 'light');
  assert.equal(estimateActivityLevel(4), 'moderate');
  assert.equal(estimateActivityLevel(8), 'active');
  assert.equal(estimateActivityLevel(12), 'extreme');
});

test('normalizeHeightToCm converts meter-scale values', () => {
  assert.equal(normalizeHeightToCm(1.8), 180);
  assert.equal(normalizeHeightToCm(180), 180, 'already-cm passes through');
});
