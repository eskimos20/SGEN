/**
 * ErgSession — the workout player engine (TrainerRoad-style).
 *
 * Owns a 1 Hz tick: computes the instantaneous target from the
 * WorkoutTimeline (+ bias trims from Click/Play or on-screen ±), writes
 * ERG to the trainer when the target changes, records ride samples,
 * and emits state for the ride screen.
 *
 * Events:
 *   'state'  — every tick: {elapsedSec, segmentIndex, segment,
 *                           targetWatts, biasWatts, remainingSec,
 *                           segmentRemainingSec, paused, finished}
 *   'shift'  — bias changed via controller: {biasWatts}
 */
export class ErgSession extends EventTarget {
  /**
   * @param {WorkoutTimeline} timeline
   * @param {import('../trainer/Trainer.js').Trainer} trainer
   * @param {import('./TelemetryStore.js').TelemetryStore} telemetry
   */
  constructor(timeline, trainer, telemetry) {
    super();
    this.timeline = timeline;
    this.trainer = trainer;
    this.telemetry = telemetry;

    this.elapsedSec = 0;
    this.paused = false;
    this.finished = false;
    this.biasWatts = 0;      // Click/Play or UI ± trim, additive watts
    this.biasPct = 0;        // percent-of-target trim alternative
    this.lastWrittenTarget = null;
    this.writeIntervalMs = 2000;   // don't spam the trainer — write at most every 2 s
    this.lastWriteMs = 0;
    this.timer = null;
    this.startedAt = null;
  }

  /** Begin the workout — claims control if not already held. */
  async start() {
    this.startedAt = Date.now();
    try { await this.trainer.sendControl({ opcode: 0x07, params: new Uint8Array(0) }); } catch (_) { /* start/resume best effort */ }
    this.#tick();
    this.timer = setInterval(() => this.#tick(), 1000);
  }

  pause() {
    this.paused = true;
    // Freeze resistance at a low level while paused so legs aren't
    // forced against the last ERG target.
    this.trainer.sendErgTargetPower(50).catch(() => {});
    this.#emitState();
  }

  resume() {
    this.paused = false;
    this.lastWrittenTarget = null; // force re-write of current target
    this.#emitState();
  }

  /** Jump to the next segment boundary. */
  skipSegment() {
    const hit = this.timeline.segmentAt(this.elapsedSec);
    if (!hit) return;
    this.elapsedSec = hit.segment.endSec;
    this.lastWrittenTarget = null;
    this.#tick();
  }

  /** Nudge the target — Click/Play presses or on-screen ±. */
  adjustBias(deltaWatts) {
    this.biasWatts += deltaWatts;
    this.lastWrittenTarget = null;
    this.dispatchEvent(new CustomEvent('shift', { detail: { biasWatts: this.biasWatts } }));
    this.#emitState();
  }

  async stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.finished = true;
    try { await this.trainer.sendControl({ opcode: 0x08, params: new Uint8Array(0) }); } catch (_) { /* best effort */ }
    this.#emitState();
  }

  async #tick() {
    if (this.paused) { this.#emitState(); return; }
    if (this.finished) return;

    this.elapsedSec += 1;
    if (this.elapsedSec >= this.timeline.totalSec) {
      await this.stop();
      return;
    }

    const hit = this.timeline.segmentAt(this.elapsedSec);
    if (!hit) { this.#emitState(); return; }

    const baseTarget = this.timeline.targetAt(this.elapsedSec);
    const target = Math.max(0, (baseTarget ?? 0) + this.biasWatts);

    // Write on target change or as a keep-alive every writeInterval.
    const now = Date.now();
    if ((target !== this.lastWrittenTarget || now - this.lastWriteMs > this.writeIntervalMs * 5)
        && now - this.lastWriteMs > 250) {
      this.lastWriteMs = now;
      try {
        await this.trainer.sendErgTargetPower(target);
        this.lastWrittenTarget = target;
      } catch (_) { /* trainer may drop — next tick retries */ }
    }

    // Driver housekeeping (retry/ERG-emulation loops).
    try { await this.trainer.tick(); } catch (_) { /* best effort */ }

    // Record the sample.
    const t = this.telemetry.state;
    this.telemetry.recordSample({
      sec: this.elapsedSec,
      power: t.powerWatts ?? 0,
      cadence: t.cadenceRpm ?? 0,
      hr: t.heartRate ?? 0,
      speed: t.speedKmh ?? 0,
      target,
    });
    this.telemetry.update({ targetWatts: target, ergBiasWatts: this.biasWatts });

    this.#emitState(hit);
  }

  #emitState(hit = this.timeline.segmentAt(this.elapsedSec)) {
    this.dispatchEvent(new CustomEvent('state', {
      detail: {
        elapsedSec: this.elapsedSec,
        totalSec: this.timeline.totalSec,
        segmentIndex: hit?.index ?? -1,
        segment: hit?.segment ?? null,
        segmentOffsetSec: hit?.offsetSec ?? 0,
        segmentRemainingSec: hit ? hit.segment.endSec - this.elapsedSec : 0,
        targetWatts: this.lastWrittenTarget,
        biasWatts: this.biasWatts,
        paused: this.paused,
        finished: this.finished,
      },
    }));
  }
}
