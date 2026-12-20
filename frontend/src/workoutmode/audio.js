/**
 * Interval-transition beeps — lazy AudioContext. unlockAudio() is
 * called from the Start Workout click so the context is running
 * before the first countdown fires (autoplay policy needs a prior
 * user gesture on the page).
 */
let ctx = null;

// Persisted sound preference — survives reloads and navigation.
const SOUND_KEY = 'sgen.workoutmode.sound';
let enabled = (() => {
  try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch (_) { return true; }
})();
export const soundEnabled = () => enabled;
export const setSoundEnabled = (on) => {
  enabled = on;
  try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch (_) { /* storage full/blocked */ }
};

const ac = () => {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
};

export const unlockAudio = () => { try { ac(); } catch (_) { /* no WebAudio */ } };

const tone = (freqHz, durationSec, peak = 0.18) => {
  if (!enabled) return;
  try {
    const c = ac();
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz, t);
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + durationSec + 0.02);
  } catch (_) { /* audio unavailable — ride on silently */ }
};

/** Short tick — fired at 3 s / 2 s / 1 s before a segment ends. */
export const countdownBeep = () => tone(1100, 0.11, 0.15);

/** Longer, brighter 'go' — fired when the new segment starts. */
export const goBeep = () => tone(1660, 0.45, 0.2);
