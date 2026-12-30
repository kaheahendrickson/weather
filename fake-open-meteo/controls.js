// The delays and failures that are switched on, and counts of what they did.
export const FAILURES = [
  'none',
  'error', // answers with `status` and Open-Meteo's error body
  'hang', // accepts the request and never answers
  'disconnect', // drops the connection without answering
  'cut-off', // drops the connection halfway through the answer
  'bad-json', // answers 200 with an HTML page
  'wrong-shape', // answers 200 with JSON that lacks the expected fields
];
const ENDPOINTS = ['search', 'forecast'];
const NORMAL = { delayMs: 0, jitterMs: 0, failure: 'none', status: 503, failureRate: 1 };
const RECENT = 50;

const between = (min, max) => (value) =>
  Number.isFinite(value) && value >= min && value <= max
    ? undefined
    : `must be a number from ${min} to ${max}`;
const CHECKS = {
  delayMs: between(0, 600_000),
  jitterMs: between(0, 600_000),
  failure: (value) =>
    FAILURES.includes(value) ? undefined : `must be one of: ${FAILURES.join(', ')}`,
  status: (value) =>
    Number.isInteger(value) && value >= 400 && value <= 599
      ? undefined
      : 'must be a whole number from 400 to 599',
  failureRate: between(0, 1),
  forSeconds: between(1, 86_400),
};

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

export class InvalidControls extends Error {}

export class Controls {
  #settings;
  #stats;
  #recent;

  constructor() {
    this.reset();
  }

  /** Everything back to normal, with the counts at zero. */
  reset() {
    this.#settings = Object.fromEntries(ENDPOINTS.map((name) => [name, { ...NORMAL }]));
    this.#stats = Object.fromEntries(
      ENDPOINTS.map((name) => [name, { requests: 0, inProgress: 0, mostInProgress: 0, outcomes: {} }]),
    );
    this.#recent = [];
  }

  /**
   * Changes only what is named, for `search`, `forecast` or `all`. With `forSeconds`, that
   * endpoint goes back to normal by itself afterwards. Without it, the change stays.
   */
  change(body) {
    if (!isObject(body)) throw new InvalidControls('Send a JSON object.');
    for (const [name, wanted] of Object.entries(body)) {
      if (name !== 'all' && !ENDPOINTS.includes(name)) {
        throw new InvalidControls(`Unknown endpoint "${name}". Use search, forecast or all.`);
      }
      if (!isObject(wanted)) throw new InvalidControls(`${name} must be an object.`);
      for (const [key, value] of Object.entries(wanted)) {
        if (!Object.hasOwn(CHECKS, key)) {
          throw new InvalidControls(
            `Unknown setting "${key}". Use ${Object.keys(CHECKS).join(', ')}.`,
          );
        }
        const problem = CHECKS[key](value);
        if (problem) throw new InvalidControls(`${name}.${key} ${problem}.`);
      }
    }
    // Everything is valid, so nothing is left half changed. `all` goes first, so that a named
    // endpoint in the same request wins.
    const names = Object.keys(body).sort((a, b) => Number(b === 'all') - Number(a === 'all'));
    for (const name of names) {
      const { forSeconds, ...settings } = body[name];
      for (const endpoint of name === 'all' ? ENDPOINTS : [name]) {
        this.#settings[endpoint] = {
          ...this.current(endpoint),
          ...settings,
          endsAt: forSeconds && Date.now() + forSeconds * 1000,
        };
      }
    }
  }

  current(endpoint) {
    const settings = this.#settings[endpoint];
    if (settings.endsAt && Date.now() >= settings.endsAt) {
      this.#settings[endpoint] = { ...NORMAL };
    }
    return this.#settings[endpoint];
  }

  /** Counts a request and decides what happens to it. */
  begin(endpoint, url) {
    const { delayMs, jitterMs, failure, failureRate, status } = this.current(endpoint);
    const stats = this.#stats[endpoint];
    stats.requests++;
    stats.mostInProgress = Math.max(stats.mostInProgress, ++stats.inProgress);
    const entry = { at: new Date().toISOString(), url, outcome: 'in progress' };
    this.#recent.unshift(entry);
    this.#recent.length = Math.min(this.#recent.length, RECENT);
    return {
      delay: delayMs + Math.random() * jitterMs,
      failure: Math.random() < failureRate ? failure : 'none',
      status,
      end: (outcome) => {
        entry.outcome = outcome;
        stats.inProgress--;
        stats.outcomes[outcome] = (stats.outcomes[outcome] ?? 0) + 1;
      },
    };
  }

  report() {
    const settings = ENDPOINTS.map((name) => {
      const { endsAt, ...rest } = this.current(name);
      return [name, { ...rest, endsAt: endsAt ? new Date(endsAt).toISOString() : null }];
    });
    return {
      settings: Object.fromEntries(settings),
      stats: this.#stats,
      recent: this.#recent,
    };
  }
}
