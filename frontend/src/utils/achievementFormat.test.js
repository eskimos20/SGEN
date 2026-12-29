import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatAchievementMessage, getAchievementValue, getLthrDuration, sortAchievements } from './achievementFormat.js';

test('prefers the upstream message when present and meaningful', () => {
  assert.equal(
    formatAchievementMessage({ message: 'FTP 300w', achievementType: 'FTP_UP' }),
    'FTP 300w'
  );
});

test('ignores message when it is just the type name or "null"', () => {
  assert.equal(
    formatAchievementMessage({ message: 'FTP_UP', achievementType: 'FTP_UP', newFtpValue: 300, effortWatts: 310, effortSeconds: 1200 }),
    'FTP 300w from 20m at 310w'
  );
  assert.equal(
    formatAchievementMessage({ message: 'null', achievementType: 'LTHR_UP', newLthrValue: 170 }),
    'LTHR 170 bpm'
  );
});

test('FTP fallback includes duration with seconds when non-zero', () => {
  assert.equal(
    formatAchievementMessage({ achievementType: 'FTP_UP', newFtpValue: 295, effortWatts: 300, effortSeconds: 1250 }),
    'FTP 295w from 20m50s at 300w'
  );
});

test('BEST_POWER and BEST_PACE fallbacks', () => {
  assert.equal(
    formatAchievementMessage({ achievementType: 'BEST_POWER', watts: 800, secs: 65 }),
    'Best Power: 800w for 1m5s'
  );
  assert.equal(
    formatAchievementMessage({ achievementType: 'BEST_PACE', distance: 10000, secs: 2400 }),
    'Best Pace: 10.00km in 40m'
  );
});

test('generic fallback humanizes the type', () => {
  assert.equal(formatAchievementMessage({ achievementType: 'SOME_NEW_TYPE' }), 'SOME NEW TYPE');
});

test('LTHR value falls back to parsing bpm out of the message', () => {
  assert.equal(getAchievementValue({ achievementType: 'LTHR_UP', message: '1h at 182 bpm' }), 182);
  assert.equal(getAchievementValue({ achievementType: 'LTHR_UP', newLthrValue: 175 }), 175);
  assert.equal(getAchievementValue({ achievementType: 'LTHR_UP' }), 0);
});

test('LTHR duration parses hours and minutes from message', () => {
  assert.equal(getLthrDuration({ achievementType: 'LTHR_UP', message: '1h at 182 bpm' }), 60);
  assert.equal(getLthrDuration({ achievementType: 'LTHR_UP', message: '98% of 20m at 188 bpm' }), 20);
  assert.equal(getLthrDuration({ achievementType: 'FTP_UP', message: '1h at 182 bpm' }), 0);
});

test('sort by date puts newest first and does not mutate input', () => {
  const input = [
    { achievementType: 'FTP_UP', achievementDate: '2026-10-01' },
    { achievementType: 'FTP_UP', achievementDate: '2026-10-27' },
  ];
  const sorted = sortAchievements(input, 'date');
  assert.equal(sorted[0].achievementDate, '2026-10-27');
  assert.equal(input[0].achievementDate, '2026-10-01', 'input array was mutated');
});

test('sort by type groups types and orders by value descending', () => {
  const input = [
    { achievementType: 'FTP_UP', newFtpValue: 290, achievementDate: '2026-10-01' },
    { achievementType: 'BEST_POWER', watts: 900, achievementDate: '2026-10-02' },
    { achievementType: 'FTP_UP', newFtpValue: 300, achievementDate: '2026-10-03' },
  ];
  const sorted = sortAchievements(input, 'type');
  assert.equal(sorted[0].achievementType, 'BEST_POWER');
  assert.equal(sorted[1].newFtpValue, 300);
  assert.equal(sorted[2].newFtpValue, 290);
});

test('LTHR type sort prefers longer duration, then higher bpm', () => {
  const input = [
    { achievementType: 'LTHR_UP', message: '98% of 20m at 188 bpm' },
    { achievementType: 'LTHR_UP', message: '1h at 182 bpm' },
    { achievementType: 'LTHR_UP', message: '1h at 185 bpm' },
  ];
  const sorted = sortAchievements(input, 'type');
  assert.equal(sorted[0].message, '1h at 185 bpm');
  assert.equal(sorted[1].message, '1h at 182 bpm');
  assert.equal(sorted[2].message, '98% of 20m at 188 bpm');
});
