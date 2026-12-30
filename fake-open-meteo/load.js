// Load test: many users asking the backend for the weather of many cities.
// It refuses to start unless the backend gets its data from the fake.
import { parseArgs } from 'node:util';
import { TEST_CITIES } from './places.js';

// The one `npm run start:fake` sets.
const OWNER_PASSWORD = process.env.OWNER_PASSWORD ?? 'fake-owner-password';

const { values } = parseArgs({
  options: {
    backend: { type: 'string', default: 'http://127.0.0.1:8001' },
    fake: { type: 'string', default: 'http://127.0.0.1:8100' },
    cities: { type: 'string', default: '50' },
    users: { type: 'string', default: '50' },
    seconds: { type: 'string', default: '10' },
  },
});
const whole = (name, max) => {
  const value = Number(values[name]);
  if (Number.isInteger(value) && value >= 1 && value <= max) return value;
  return stop(`--${name} must be a whole number from 1 to ${max}.`);
};
const cities = whole('cities', TEST_CITIES);
const users = whole('users', 10_000);
const seconds = whole('seconds', 3600);

function stop(message) {
  console.error(message);
  process.exit(1);
}

async function report() {
  const token = process.env.CONTROL_TOKEN;
  const response = await fetch(`${values.fake}/control`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }).catch(() => stop(`The fake isn't running at ${values.fake}.`));
  if (!response.ok) stop(`The fake's controls answered ${response.status}. Is CONTROL_TOKEN right?`);
  return response.json();
}

/** Searches for a name nobody has used, and looks for that search at the fake. */
async function checkBackendUsesFake() {
  const name = `probe-${crypto.randomUUID()}`;
  await report();
  await fetch(`${values.backend}/api/cities?q=${name}`).catch(() =>
    stop(`The backend isn't running at ${values.backend}.`),
  );
  const { recent } = await report();
  if (!recent.some(({ url }) => url.includes(name))) {
    stop(`The backend at ${values.backend} doesn't use this fake. Stopped, so the real Open-Meteo isn't flooded.`);
  }
}

async function saveCities() {
  for (let number = 1; number <= cities; number++) {
    const response = await fetch(`${values.backend}/api/locations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${encodeURIComponent(OWNER_PASSWORD)}`,
      },
      body: JSON.stringify({ query: `Testville ${number}` }),
    });
    await response.arrayBuffer();
    // 409: saved by an earlier run.
    if (response.status !== 201 && response.status !== 409) {
      stop(`Saving Testville ${number} answered ${response.status}. Turn search failures off first.`);
    }
  }
  const saved = await (await fetch(`${values.backend}/api/locations`)).json();
  return saved.filter(({ name }) => name.startsWith('Testville ')).slice(0, cities);
}

await checkBackendUsesFake();
console.log(`Saving ${cities} test cities…`);
const saved = await saveCities();

console.log(`${users} users for ${seconds} seconds…`);
const before = (await report()).stats.forecast.requests;
const times = [];
const outcomes = {};
const started = performance.now();
const end = started + seconds * 1000;

async function user() {
  while (performance.now() < end) {
    const { id } = saved[Math.floor(Math.random() * saved.length)];
    const start = performance.now();
    let outcome;
    try {
      const response = await fetch(`${values.backend}/api/locations/${id}/weather`);
      const { stale } = await response.json();
      outcome = `${response.status}${stale ? ' (out of date)' : ''}`;
    } catch {
      outcome = 'no answer';
    }
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
    times.push(performance.now() - start);
  }
}
await Promise.all(Array.from({ length: users }, user));

const elapsed = (performance.now() - started) / 1000;
const after = (await report()).stats.forecast.requests;
times.sort((a, b) => a - b);
const percentile = (share) => `${Math.round(times[Math.ceil(times.length * share) - 1])} ms`;
console.log(`
Requests to the backend  ${times.length} (${Math.round(times.length / elapsed)} per second)
Answers                  ${Object.entries(outcomes).map(([name, count]) => `${name}: ${count}`).join(', ')}
Calls to the fake        ${after - before}
Half answered within     ${percentile(0.5)}
95% answered within      ${percentile(0.95)}
99% answered within      ${percentile(0.99)}
Slowest                  ${percentile(1)}`);
