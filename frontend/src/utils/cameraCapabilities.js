/* ================================
   DYNAMIC CAMERA CAPABILITY DETECTION
================================ */

/* ================================
   CODEC DETECTION
================================ */
export const detectSupportedCodecs = () => {
  const codecs = [
    { name: 'VP9', mimeType: 'video/webm;codecs=vp9' },
    { name: 'VP8', mimeType: 'video/webm;codecs=vp8' },
    { name: 'H.264', mimeType: 'video/webm;codecs=h264' },
    { name: 'AV1', mimeType: 'video/webm;codecs=av01' }
  ];

  const supported = [];
  codecs.forEach(codec => {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(codec.mimeType)) {
      supported.push(codec);
    }
  });

  return supported;
};

/* ================================
   HELPERS
================================ */
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export const stopStream = (stream) => {
  if (!stream) return;
  stream.getTracks().forEach(t => t.stop());
};

const uniqueProfiles = (profiles) => {
  const map = new Map();

  profiles.forEach(p => {
    const key = `${p.width}x${p.height}@${p.fps}`;
    map.set(key, p);
  });

  return [...map.values()].sort((a, b) =>
    (b.width * b.height) - (a.width * a.height)
  );
};

/* ================================
   DETECTION CORE (capabilities-based)
================================ */
// Standard resolutions to offer when within the camera's reported range.
const STANDARD_RESOLUTIONS = [
  { w: 3840, h: 2160 }, // 4K UHD
  { w: 2560, h: 1440 }, // 1440p QHD
  { w: 1920, h: 1080 }, // 1080p Full HD
  { w: 1280, h: 720 },  // 720p HD
  { w: 640, h: 480 },   // VGA
  { w: 320, h: 240 }    // QVGA
];

// Derive supported profiles from a single getUserMedia call by reading
// track.getCapabilities(). This avoids re-opening the camera for every
// resolution/fps combination (which made the camera light blink and was slow).
export const detectSupportedProfiles = async (deviceId) => {
  const profiles = [];
  let tempStream = null;

  try {
    tempStream = await navigator.mediaDevices.getUserMedia({
      video: { deviceId: { exact: deviceId } }
    });
  } catch (err) {
    // Exact deviceId can fail if the device is busy or the platform rejects
    // it. Try an ideal constraint as a fallback.
    console.warn('Exact deviceId failed, trying ideal:', err);
    try {
      tempStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { ideal: deviceId } }
      });
    } catch (err2) {
      console.error('Failed to open camera for capability check:', err2);
    }
  }

  if (!tempStream) return profiles;

  const track = tempStream.getVideoTracks()[0];

  let capabilities = {};
  try {
    capabilities = (track.getCapabilities && track.getCapabilities()) || {};
  } catch (err) {
    console.error('Failed to get camera capabilities:', err);
  }
  const settings = track.getSettings ? track.getSettings() : {};

  stopStream(tempStream);
  tempStream = null;

  const maxW = capabilities.width?.max || settings.width || 1280;
  const maxH = capabilities.height?.max || settings.height || 720;
  const minW = capabilities.width?.min || 0;
  const minH = capabilities.height?.min || 0;
  const maxFps = Math.floor(capabilities.frameRate?.max || settings.frameRate || 30);
  const minFps = Math.ceil(capabilities.frameRate?.min || 0);

  // Build the resolution list: native max + standard sizes within range.
  const resolutions = [{ w: maxW, h: maxH }];
  for (const res of STANDARD_RESOLUTIONS) {
    if (res.w <= maxW && res.h <= maxH && res.w >= minW && res.h >= minH) {
      resolutions.push(res);
    }
  }

  // Build the fps list within the supported range.
  const fpsValues = [];
  for (const fps of [120, 90, 60, 30, 24]) {
    if (fps <= maxFps && fps >= minFps) fpsValues.push(fps);
  }
  if (!fpsValues.includes(maxFps) && maxFps > 0) fpsValues.push(maxFps);
  if (fpsValues.length === 0) fpsValues.push(maxFps || 30);

  for (const res of resolutions) {
    for (const fps of fpsValues) {
      profiles.push({ width: res.w, height: res.h, fps });
    }
  }

  return uniqueProfiles(profiles);
};

