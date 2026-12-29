import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateWorkoutMacros, getWorkoutType } from './workoutMacros.js';

test('returns null when inputs are missing', () => {
  assert.equal(calculateWorkoutMacros(0, 75, 60), null);
  assert.equal(calculateWorkoutMacros(500, 0, 60), null);
});

test('no during-fueling for sessions under 45 minutes', () => {
  const m = calculateWorkoutMacros(400, 75, 40, 'endurance');
  assert.equal(m.during.carbsGrams, 0);
  assert.equal(m.during.applicable, false);
});

test('easy endurance rides use the base carb rate, intervals the max', () => {
  // 90 min: base 30 g/h, max 70 g/h; fueling window is (90-15)/60 = 1.25h
  const easy = calculateWorkoutMacros(900, 75, 90, 'endurance');
  const hard = calculateWorkoutMacros(900, 75, 90, 'interval');
  assert.equal(easy.during.carbsGrams, Math.round(30 * 1.25));
  assert.equal(hard.during.carbsGrams, Math.round(70 * 1.25));
  assert.ok(hard.during.carbsGrams > easy.during.carbsGrams);
});

test('intensity factor scales the carb rate continuously', () => {
  // 90 min at iF 0.5: rate = 30 + (70-30)*0.5 = 50 g/h
  const m = calculateWorkoutMacros(900, 75, 90, 'endurance', 0.5);
  assert.equal(m.during.carbsGrams, Math.round(50 * 1.25));
});

test('carb rate caps rise with duration', () => {
  // 150 min interval: max rate 85 g/h, base 40; fueling (150-15)/60 = 2.25h
  const m = calculateWorkoutMacros(1500, 75, 150, 'interval');
  assert.equal(m.during.carbsGrams, Math.round(85 * 2.25));
});

test('recovery never exceeds the 95% budget minus during-carbs', () => {
  const workoutKcal = 600;
  const m = calculateWorkoutMacros(workoutKcal, 75, 60, 'interval');
  const budget = Math.round(workoutKcal * 0.95) - m.during.carbsKcal;
  const recoveryTotal = m.postWorkout.totalKcal + m.recoveryMeal.totalKcal;
  assert.ok(recoveryTotal <= budget + 8,
    `recovery ${recoveryTotal} exceeds budget ${budget} (rounding tolerance)`);
});

test('heavier athletes get more post-workout carbs', () => {
  const light = calculateWorkoutMacros(800, 60, 90, 'endurance');
  const heavy = calculateWorkoutMacros(800, 90, 90, 'endurance');
  assert.ok(heavy.postWorkout.carbsGrams > light.postWorkout.carbsGrams);
});

test('getWorkoutType classifies by name keywords', () => {
  assert.equal(getWorkoutType({ name: 'VO2max intervals', type: 'Ride' }), 'interval');
  assert.equal(getWorkoutType({ name: 'Threshold 3x8', type: 'Ride' }), 'interval');
  assert.equal(getWorkoutType({ name: 'Sweetspot work', type: 'Ride' }), 'interval');
  assert.equal(getWorkoutType({ name: 'Easy endurance spin', type: 'Ride' }), 'endurance');
  assert.equal(getWorkoutType(null), 'endurance');
});
