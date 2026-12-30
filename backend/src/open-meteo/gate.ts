import { BusyException } from './call-budget.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const MAX_RUNNING = 10;
const MAX_WAITING = 40;
const FAILURES_BEFORE_PAUSE = 5;
const FAILURE_PAUSE = 30 * SECOND;
const FIRST_REFUSAL_PAUSE = MINUTE;
const LONGEST_PAUSE = 60 * MINUTE;

/** Open-Meteo answered 429: too many calls. */
export class RefusedError extends Error {
  constructor(readonly retryAfterMs = 0) {
    super('HTTP 429');
  }
}

/** Open-Meteo is down or broken, as opposed to disliking one request. */
export class OutageError extends Error {}

/**
 * Runs a few calls at a time, and stops calling for a while when Open-Meteo refuses or keeps
 * failing. Callers over the limit wait in a short line, and are turned away when it is full.
 */
export class Gate {
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  private pausedUntil = 0;
  private failures = 0;
  private refusals = 0;

  constructor(private readonly enabled: boolean) {}

  async run<T>(call: () => Promise<T>): Promise<T> {
    if (!this.enabled) return call();
    this.checkPause();
    await this.enter();
    try {
      // It may have been paused while this call was waiting.
      this.checkPause();
      const result = await call();
      this.failures = 0;
      this.refusals = 0;
      return result;
    } catch (error) {
      this.note(error);
      throw error;
    } finally {
      this.leave();
    }
  }

  private checkPause() {
    if (Date.now() < this.pausedUntil) throw new BusyException();
  }

  private async enter() {
    if (this.running < MAX_RUNNING) {
      this.running++;
      return;
    }
    if (this.waiting.length >= MAX_WAITING) throw new BusyException();
    // The call that finishes hands its place over, so `running` stays the same.
    await new Promise<void>((resolve) => this.waiting.push(resolve));
  }

  private leave() {
    const next = this.waiting.shift();
    if (next) next();
    else this.running--;
  }

  private note(error: unknown) {
    const now = Date.now();
    if (error instanceof RefusedError) {
      // Calls that were already running when it paused don't make the pause longer.
      if (now < this.pausedUntil) return;
      const pause = Math.max(FIRST_REFUSAL_PAUSE * 2 ** this.refusals++, error.retryAfterMs);
      this.pausedUntil = now + Math.min(pause, LONGEST_PAUSE);
    } else if (error instanceof OutageError && ++this.failures >= FAILURES_BEFORE_PAUSE) {
      // One more failure after the pause starts the next one.
      this.pausedUntil = Math.max(this.pausedUntil, now + FAILURE_PAUSE);
    }
  }
}
