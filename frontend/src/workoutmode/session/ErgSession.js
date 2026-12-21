import { countdownBeep, goBeep } from '../audio';

/**
 * ErgSession — the workout player engine (TrainerRoad-style).
 *
 * Owns a 1 Hz tick: computes the instantaneous target from the
 * WorkoutTimeline (+ bias trims from Click/Play or on-screen ±), writes
 * ERG to the trainer when the target changes, records ride samples,
 * and emits state for the ride screen.
 *
 * Events:
 *   'state'  — ~4 Hz: {elapsedSec, elapsedFloat, segmentIndex, segment,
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
    this.autoPaused = false;
    this.finished = false;
    this.biasWatts = 0;      // Click/Play or UI ± trim, additive watts
    this.biasPct = 0;        // percent-of-target trim alternative
    this.lastWrittenTarget = null;
    this.writeIntervalMs = 2000;   // don't spam the trainer — write at most every 2 s
    this.lastWriteMs = 0;
    this.smoothGen = 0;            // generation counter — aborts an in-flight ERG ramp
    this.timer = null;
    this.emitTimer = null;  // 4 Hz state pump so the UI clock/progress sweep smoothly
    this.lastTickMs = 0;    // wall-clock of the last 1 Hz tick — sub-second fraction base
    this.startedAt = null;
    this.started = false;
    this.stopped = false;   // user ended early — resumable + savable
    this.lastWarnSec = -1;  // last countdown second already beeped
    this.lastSegIdx = -1;   // last segment index the 'go' beep fired for
    this.ticking = false;   // re-entrancy guard — ticks never overlap
  }

  /** Begin the workout — claims control if not already held. The
   *  clock stays at 0:00 until the rider actually starts pedaling. */
  async start() {
    this.startedAt = Date.now();
    this.started = true;
    try { await this.trainer.sendControl({ opcode: 0x07, params: new Uint8Array(0) }); } catch (_) { /* start/resume best effort */ }
    this.lastTickMs = Date.now();
    this.timer = setInterval(() => this.#tick(), 1000);
    this.emitTimer = setInterval(() => this.#emitState(), 250);
    this.#emitState();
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
    this.lastTickMs = Date.now();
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

  /** User ends the ride — clock stops, trainer releases, but the
   *  session stays resumable and the recording stays savable. */
  async stop() {
    clearInterval(this.timer);
    clearInterval(this.emitTimer);
    this.timer = null;
    this.emitTimer = null;
    this.smoothGen += 1;      // abort any in-flight ERG ramp
    this.stopped = true;
    try { await this.trainer.sendControl({ opcode: 0x08, params: new Uint8Array(0) }); } catch (_) { /* best effort */ }
    this.#emitState();
  }

  /** Tear the session down — clears the tick timer and releases the
   *  trainer. A disposed session emits nothing and must not be
   *  reused; call when leaving the ride or replacing the session. */
  dispose() {
    clearInterval(this.timer);
    clearInterval(this.emitTimer);
    this.timer = null;
    this.emitTimer = null;
    this.smoothGen += 1;      // abort any in-flight ERG ramp
    this.trainer = null;
  }

  /** Write an ERG target, stepping from the previously written value
   *  to the new one over ~1 s so resistance ramps in instead of
   *  jolting at each segment boundary. A newer write supersedes an
   *  in-flight ramp via the generation counter, and a
   *  stopped/disposed session aborts mid-ramp. Bias nudges bypass
   *  the ramp — adjustBias nulls lastWrittenTarget, which reads as
   *  'no previous value' and writes directly. */
  async #writeTarget(target) {
    const gen = ++this.smoothGen;
    const from = this.lastWrittenTarget;
    this.lastWrittenTarget = target;
    this.lastWriteMs = Date.now();
    try {
      if (from == null || from === target) {
        await this.trainer.sendErgTargetPower(target);
        return;
      }
      // Time-interpolated ramp over ~1 s: write every 50 ms but only
      // when the rounded value actually moved — large jumps get ~20
      // writes (effectively continuous), small ones skip duplicates.
      const rampMs = 1000;
      const t0 = Date.now();
      let last = -1;
      for (;;) {
        if (gen !== this.smoothGen || !this.trainer) return;
        const f = Math.min(1, (Date.now() - t0) / rampMs);
        const v = Math.round(from + (target - from) * f);
        if (v !== last) {
          await this.trainer.sendErgTargetPower(v);
          last = v;
        }
        if (f >= 1) return;
        await new Promise((r) => setTimeout(r, 50));
      }
    } catch (_) { /* trainer may drop — the next tick retries */ }
  }

  /** Pick a stopped session back up where the clock left it. */
  async continueRide() {
    if (!this.stopped || this.finished) return;
    this.stopped = false;
    this.paused = false;
    this.autoPaused = false;
    this.lastWrittenTarget = null;
    try { await this.trainer.sendControl({ opcode: 0x07, params: new Uint8Array(0) }); } catch (_) { /* best effort */ }
    this.lastTickMs = Date.now();
    this.timer = setInterval(() => this.#tick(), 1000);
    this.emitTimer = setInterval(() => this.#emitState(), 250);
    this.#emitState();
  }

  async #tick() {
    // Never overlap ticks: an ERG ramp inside #writeTarget can hold
    // an await for over a second, and a concurrent tick would bump
    // elapsedSec under it — the resumed tick then records a duplicate
    // sec and the stream develops a hole. If a tick is still busy we
    // simply skip this round; the clock lags rather than corrupts.
    if (this.ticking) return;
    this.ticking = true;
    try {
      this.lastTickMs = Date.now();
      if (this.paused) { this.#emitState(); return; }
      if (this.finished) return;

      // The timeline only advances while the rider is actually
      // pedaling. The clock freezes the instant power reads zero —
      // no grace period — and the same check also runs at emit rate
      // (4 Hz) so the pause lands within ~250 ms of the zero reading.
      this.autoPaused = !this.#isMoving();
      if (this.autoPaused) { this.#emitState(); return; }

      const sec = ++this.elapsedSec;
      if (sec >= this.timeline.totalSec) {
        // Natural completion — not resumable, unlike a user stop.
        clearInterval(this.timer);
        clearInterval(this.emitTimer);
        this.timer = null;
        this.emitTimer = null;
        this.finished = true;
        this.stopped = false;
        try { await this.trainer.sendControl({ opcode: 0x08, params: new Uint8Array(0) }); } catch (_) { /* best effort */ }
        this.#emitState();
        return;
      }

      const hit = this.timeline.segmentAt(sec);
      if (!hit) { this.#emitState(); return; }

      const baseTarget = this.timeline.targetAt(sec);
      const target = Math.max(0, (baseTarget ?? 0) + this.biasWatts);

      // Write on target change or as a keep-alive every writeInterval.
      // Fire-and-forget: the ramp inside runs its own schedule — the
      // tick must not sit in its awaits or the next interval overlaps.
      const now = Date.now();
      if ((target !== this.lastWrittenTarget || now - this.lastWriteMs > this.writeIntervalMs * 5)
          && now - this.lastWriteMs > 250) {
        void this.#writeTarget(target);
      }

      // Driver housekeeping (retry/ERG-emulation loops).
      try { await this.trainer.tick(); } catch (_) { /* best effort */ }

      // Record the sample — sec captured at increment time so a
      // delayed tick can't stamp someone else's value.
      const t = this.telemetry.state;
      this.telemetry.recordSample({
        sec,
        power: t.powerWatts ?? 0,
        cadence: t.cadenceRpm ?? 0,
        hr: t.heartRate ?? 0,
        speed: t.speedKmh ?? 0,
        target,
      });
      this.telemetry.update({ targetWatts: target, ergBiasWatts: this.biasWatts });

      this.#emitState(hit);
    } finally {
      this.ticking = false;
    }
  }

  /** Elapsed ride time with a sub-second fraction, so UI countdowns,
   *  progress bars and the graph cursor sweep smoothly and all reach
   *  the segment boundary at the same instant. The fraction only
   *  advances while the ride clock is actually running — it freezes
   *  on pause/auto-pause/stop/finish. */
  #elapsedFloat() {
    const running = this.timer != null && this.started
      && !this.paused && !this.stopped && !this.finished && !this.autoPaused;
    if (!running) return this.elapsedSec;
    return this.elapsedSec + Math.min(1, (Date.now() - this.lastTickMs) / 1000);
  }

  /** Live pedaling check: cadence AND power must both be reported
   *  within the last ~4 s — otherwise power/cadence lingering from
   *  before the ride (or a dead link) would drive the clock on their
   *  own. Shared by the 1 Hz tick and the 4 Hz emit. */
  #isMoving() {
    const t0 = this.telemetry.state;
    const fresh = t0.lastMetricsMs > 0 && (Date.now() - t0.lastMetricsMs) < 4000;
    return fresh && (t0.cadenceRpm ?? 0) > 0 && (t0.powerWatts ?? 0) > 0;
  }

  #emitState(hit = this.timeline.segmentAt(this.elapsedSec)) {
    // Re-check pedaling at emit rate so power reaching zero freezes
    // the clock within ~250 ms instead of waiting for the 1 Hz tick.
    if (this.timer != null && !this.paused) {
      this.autoPaused = !this.#isMoving();
    }
    const elapsedFloat = this.#elapsedFloat();

    // Interval countdown: a tick at 3 s / 2 s / 1 s remaining, then a
    // brighter 'go' tone on the segment change itself. Evaluated at
    // emit rate (~4 Hz) so each beep lands on its second.
    const runningNow = this.timer != null && this.started
      && !this.paused && !this.stopped && !this.finished && !this.autoPaused;
    if (runningNow && hit) {
      const warn = Math.ceil(hit.segment.endSec - elapsedFloat - 0.05);
      if (warn >= 1 && warn <= 3 && warn !== this.lastWarnSec) {
        this.lastWarnSec = warn;
        countdownBeep();
      }
      if (hit.index !== this.lastSegIdx) {
        this.lastSegIdx = hit.index;
        goBeep();
      }
    }
    this.dispatchEvent(new CustomEvent('state', {
      detail: {
        elapsedSec: this.elapsedSec,
        elapsedFloat,
        totalSec: this.timeline.totalSec,
        segmentIndex: hit?.index ?? -1,
        segment: hit?.segment ?? null,
        segmentOffsetSec: hit?.offsetSec ?? 0,
        segmentRemainingSec: hit ? Math.max(0, hit.segment.endSec - elapsedFloat) : 0,
        // The effective target (base + bias), not the write marker —
        // lastWrittenTarget is nulled on every bias nudge to force a
        // re-write, which would flash '—' in the UI until the next
        // tick (and stay '—' while a button is held for repeat).
        targetWatts: hit
          ? Math.max(0, Math.round((this.timeline.targetAt(this.elapsedSec) ?? 0) + this.biasWatts))
          : null,
        biasWatts: this.biasWatts,
        // Whether the trainer honours ERG writes — read at connect via
        // the FTMS feature bits (telemetry-only units report false).
        ergCapable: this.trainer?.ergCapable !== false,
        paused: this.paused,
        autoPaused: this.autoPaused,
        started: this.started,
        stopped: this.stopped,
        finished: this.finished,
      },
    }));
  }
}
