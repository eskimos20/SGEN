// Pure formatting helpers for the ride screen — no React.

/** mm:ss or h:mm:ss depending on magnitude. */
export const fmt = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
           : `${m}:${sec.toString().padStart(2, '0')}`;
};

/** Display label for a workout step. */
export const segLabel = (s) => s.label || (s.isRamp ? `Ramp ${s.startPct}→${s.endPct}%` : `${s.startPct}% FTP`);

/** Effective watts for a step — ±bias (Click/on-screen buttons)
 *  raises the target of everything not yet ridden, same rule the
 *  graph bars use. Steps already ridden keep their original target. */
export const segWatts = (s, i, segIdx, biasWatts, ftp) => {
  const bias = i != null && i < segIdx ? 0 : (biasWatts ?? 0);
  return Math.round(((s.startPct + s.endPct) / 2) * (ftp || 200) / 100) + bias;
};
