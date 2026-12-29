/**
 * Pure derivations over detected camera profiles — which resolutions and
 * frame rates to offer in the UI, which camera to preselect, and how
 * resolution/fps dropdown values map back to concrete profiles.
 * Extracted from useBikeFitRecording so the selection rules are testable.
 */

/** Preferred camera: 4K/BRIO first, then external/USB, then the first. */
export function pickPreferredCamera(cameras) {
  if (!cameras || cameras.length === 0) return null;
  const label = c => (c.label || '').toLowerCase();
  return (
    cameras.find(c => label(c).includes('brio') || label(c).includes('4k')) ||
    cameras.find(c => label(c).includes('usb') || label(c).includes('external')) ||
    cameras[0]
  );
}

/** One entry per resolution that has at least one working FPS, largest first. */
export function deriveResolutions(profiles) {
  const resolutionMap = new Map();
  (profiles || []).forEach(p => {
    const key = `${p.width}x${p.height}`;
    if (!resolutionMap.has(key)) {
      resolutionMap.set(key, { width: p.width, height: p.height });
    }
  });
  return Array.from(resolutionMap.values())
    .sort((a, b) => (b.width * b.height) - (a.width * a.height))
    .map(r => ({
      value: `${r.width}x${r.height}`,
      label: `${r.width}×${r.height}`
    }));
}

/** FPS values that actually work for the selected profile's resolution. */
export function deriveFpsValues(profiles, selectedProfile) {
  if (!selectedProfile) return [];
  return (profiles || [])
    .filter(p => p.width === selectedProfile.width && p.height === selectedProfile.height)
    .sort((a, b) => b.fps - a.fps)
    .map(p => ({ value: p.fps, label: `${p.fps} fps` }));
}

/** First profile matching a "WxH" dropdown value. */
export function profileForResolution(profiles, resolutionStr) {
  if (!resolutionStr) return null;
  const [width, height] = resolutionStr.split('x').map(Number);
  return (profiles || []).find(p => p.width === width && p.height === height) || null;
}

/** Profile matching both the current resolution and a new fps value. */
export function profileForFps(profiles, selectedProfile, fpsStr) {
  if (!fpsStr || !selectedProfile) return null;
  const fps = parseInt(fpsStr);
  return (profiles || []).find(p =>
    p.width === selectedProfile.width &&
    p.height === selectedProfile.height &&
    p.fps === fps
  ) || null;
}
