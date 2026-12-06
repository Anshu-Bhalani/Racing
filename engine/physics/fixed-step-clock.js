/**
 * Fixed-step simulation clock. The renderer may run at any frame rate; physics
 * callbacks always receive the same SI-second timestep.
 */
export class FixedStepClock {
  constructor({ hz = 120, maxSubSteps = 12, maxFrameDelta = 0.1 } = {}) {
    if (!Number.isFinite(hz) || hz <= 0) throw new TypeError('Physics frequency must be a positive number.');
    if (!Number.isInteger(maxSubSteps) || maxSubSteps < 1) throw new TypeError('maxSubSteps must be a positive integer.');
    if (!Number.isFinite(maxFrameDelta) || maxFrameDelta <= 0) throw new TypeError('maxFrameDelta must be a positive number.');

    this.hz = hz;
    this.stepSeconds = 1 / hz;
    this.maxSubSteps = maxSubSteps;
    this.maxFrameDelta = maxFrameDelta;
    this.accumulator = 0;
    this.totalSteps = 0;
    this.totalDroppedSeconds = 0;
  }

  /** Advance by render-frame time and invoke step exactly once per fixed tick. */
  advance(frameDeltaSeconds, step) {
    if (typeof step !== 'function') throw new TypeError('A fixed-step callback is required.');
    const incoming = Number.isFinite(frameDeltaSeconds) ? Math.max(0, frameDeltaSeconds) : 0;
    const accepted = Math.min(incoming, this.maxFrameDelta);
    let droppedSeconds = Math.max(0, incoming - accepted);
    this.accumulator += accepted;

    // Bound the backlog before stepping, preventing a spiral of death after a
    // long browser pause or a severely delayed render frame.
    const maximumBacklog = this.stepSeconds * this.maxSubSteps;
    if (this.accumulator > maximumBacklog) {
      droppedSeconds += this.accumulator - maximumBacklog;
      this.accumulator = maximumBacklog;
    }

    let steps = 0;
    const epsilon = this.stepSeconds * 1e-9;
    while (this.accumulator + epsilon >= this.stepSeconds && steps < this.maxSubSteps) {
      step(this.stepSeconds);
      this.accumulator -= this.stepSeconds;
      if (this.accumulator < 0 && this.accumulator > -epsilon) this.accumulator = 0;
      steps++;
      this.totalSteps++;
    }

    // Protect against accumulated floating-point residue or an unexpected
    // callback/runtime stall. Keep only the interpolation remainder.
    if (this.accumulator >= this.stepSeconds) {
      const remainder = this.accumulator % this.stepSeconds;
      droppedSeconds += this.accumulator - remainder;
      this.accumulator = remainder;
    }
    this.totalDroppedSeconds += droppedSeconds;

    return {
      steps,
      alpha: Math.min(1, Math.max(0, this.accumulator / this.stepSeconds)),
      droppedSeconds,
      stepSeconds: this.stepSeconds
    };
  }

  reset() {
    this.accumulator = 0;
  }
}
