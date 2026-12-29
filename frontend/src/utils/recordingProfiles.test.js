import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pickPreferredCamera,
  deriveResolutions,
  deriveFpsValues,
  profileForResolution,
  profileForFps
} from './recordingProfiles.js';

const cam = (label, id) => ({ label, deviceId: id, kind: 'videoinput' });
const prof = (width, height, fps) => ({ width, height, fps });

test('pickPreferredCamera prefers BRIO/4K over everything', () => {
  const cams = [cam('Integrated Camera', 'a'), cam('USB Webcam', 'b'), cam('Logitech BRIO 4K', 'c')];
  assert.equal(pickPreferredCamera(cams).deviceId, 'c');
});

test('pickPreferredCamera falls back to external USB then first', () => {
  const noBrio = [cam('Integrated Camera', 'a'), cam('USB Webcam', 'b')];
  assert.equal(pickPreferredCamera(noBrio).deviceId, 'b');
  const builtinOnly = [cam('Integrated Camera', 'a'), cam('FaceTime HD', 'd')];
  assert.equal(pickPreferredCamera(builtinOnly).deviceId, 'a');
});

test('pickPreferredCamera handles empty input', () => {
  assert.equal(pickPreferredCamera([]), null);
  assert.equal(pickPreferredCamera(null), null);
});

test('deriveResolutions dedupes fps variants and sorts largest first', () => {
  const profiles = [
    prof(640, 480, 30), prof(640, 480, 60),
    prof(1920, 1080, 30), prof(1280, 720, 60)
  ];
  const res = deriveResolutions(profiles);
  assert.deepEqual(res.map(r => r.value), ['1920x1080', '1280x720', '640x480']);
});

test('deriveResolutions uses multiplication sign in labels', () => {
  assert.equal(deriveResolutions([prof(1920, 1080, 30)])[0].label, '1920×1080');
});

test('deriveFpsValues only offers fps working at the selected resolution', () => {
  const profiles = [prof(640, 480, 30), prof(640, 480, 60), prof(1920, 1080, 15)];
  const fps = deriveFpsValues(profiles, prof(640, 480, 30));
  assert.deepEqual(fps.map(f => f.value), [60, 30]);
});

test('deriveFpsValues is empty without a selection', () => {
  assert.deepEqual(deriveFpsValues([prof(640, 480, 30)], null), []);
});

test('profileForResolution finds the first profile at that resolution', () => {
  const profiles = [prof(640, 480, 30), prof(640, 480, 60)];
  assert.equal(profileForResolution(profiles, '640x480').fps, 30);
  assert.equal(profileForResolution(profiles, '999x999'), null);
  assert.equal(profileForResolution(profiles, ''), null);
});

test('profileForFps matches resolution and fps together', () => {
  const profiles = [prof(640, 480, 30), prof(640, 480, 60), prof(1920, 1080, 60)];
  const match = profileForFps(profiles, prof(640, 480, 30), '60');
  assert.equal(match.width, 640, 'must not jump to the 1080p 60fps profile');
  assert.equal(profileForFps(profiles, null, '60'), null);
  assert.equal(profileForFps(profiles, prof(640, 480, 30), ''), null);
});
