// The stress tests, for k6. Start them with run.js, which sets up what they run against.
import exec from 'k6/execution';
import http from 'k6/http';
import { sleep } from 'k6';
import { browser } from 'k6/browser';
import { Counter, Rate, Trend } from 'k6/metrics';
import { search } from '../fake-open-meteo/places.js';

const { TEST, SECRET, MINUTES, RATES, FAKE_PORT, BACKEND_PORT, PAGE_PORT } = __ENV;
// Only ports can be chosen, so the tests can't be pointed at another computer.
const FAKE = `http://127.0.0.1:${FAKE_PORT}`;
const API = `http://127.0.0.1:${BACKEND_PORT}/api`;
const PAGE = `http://127.0.0.1:${PAGE_PORT}/`;

// Testville 1 to 10 are the featured cities. The next ones are saved by many visitors, and the
// rest by hardly anyone.
const FIRST_POPULAR = 11;
const FIRST_RARE = 1001;
const LAST_CITY = 10_000;

// Pass marks.
const PAGE_WITHIN_MS = 500;
const TROUBLE_SHARE = 0.01;

// What a visit is like: how many saved cities at most, and how many of those are rare.
const VISITS = {
  rising: { popular: 100, rare: 0.2 },
  // Only saved cities, so that the backend is the limit and not the allowance for Open-Meteo.
  capacity: { popular: 100, rare: 0 },
  busy: { popular: 100, rare: 0.2 },
  greedy: { popular: 100, rare: 0.2 },
  outage: { popular: 20, rare: 0 },
  // Few enough to stay within the hourly allowance for Open-Meteo.
  soak: { popular: 100, rare: 0.01 },
};
const MAX_OWN = 5;

const PHASES = [
  // In the outage test: name, end in seconds, and what the fake does.
  ['normal', 60, {}],
  ['slow', 120, { delayMs: 3000, jitterMs: 1000 }],
  ['down', 180, { delayMs: 0, jitterMs: 0, failure: 'error' }],
  ['recovering', 225, { failure: 'none' }],
  ['recovered', 270, {}],
];
const OUTAGE_SECONDS = PHASES[PHASES.length - 1][1];

const pageReady = new Trend('page_ready', true);
const trouble = new Rate('visits_with_trouble');
const answers = {
  current: new Counter('answers_current'),
  stale: new Counter('answers_out_of_date'),
  busy: new Counter('answers_busy'),
  refused: new Counter('answers_refused'),
  failed: new Counter('answers_failed'),
};
const cardsWithoutWeather = new Counter('page_cards_without_weather');
const cardsOutOfDate = new Counter('page_cards_out_of_date');
const pageChecks = new Counter('page_checks');

const visits = (rate, seconds, startTime = 0) => ({
  executor: 'constant-arrival-rate',
  exec: 'visit',
  rate,
  timeUnit: '1s',
  duration: `${seconds}s`,
  startTime: `${startTime}s`,
  preAllocatedVUs: Math.min(1000, Math.max(20, rate)),
  maxVUs: Math.min(1000, Math.max(200, rate)),
  gracefulStop: '10s',
});

/** One scenario for each rate, one after the other. */
function steps(defaults, seconds) {
  const rates = RATES ? RATES.split(',').map(Number) : defaults;
  return Object.fromEntries(
    rates.map((rate, index) => [`visits_${rate}`, visits(rate, seconds, index * seconds)]),
  );
}

const watcher = (seconds) => ({
  executor: 'per-vu-iterations',
  exec: 'watch',
  vus: 1,
  iterations: 1,
  maxDuration: `${seconds + 60}s`,
  options: { browser: { type: 'chromium' } },
  env: { WATCH_SECONDS: String(seconds) },
});

function plan() {
  switch (TEST) {
    case 'rising':
      return steps([25, 50, 100, 200, 400, 800, 1600], 20);
    case 'capacity':
      return steps([50, 100, 200, 300, 400, 600, 800, 1200], 20);
    case 'busy': {
      const scenarios = steps([1, 2, 4, 8, 16], 60);
      return { ...scenarios, page: watcher(60 * Object.keys(scenarios).length) };
    }
    case 'greedy':
      return {
        before: visits(1, 90),
        during: visits(1, 120, 90),
        greedy: { ...visits(20, 120, 90), exec: 'greedy' },
      };
    case 'outage':
      return {
        visitors: visits(3, OUTAGE_SECONDS),
        faults: { executor: 'per-vu-iterations', exec: 'faults', vus: 1, iterations: 1 },
        page: watcher(OUTAGE_SECONDS),
      };
    case 'soak':
      return { visitors: visits(10, Number(MINUTES) * 60) };
  }
  throw new Error('Start the tests with run.js.');
}

const scenarios = plan();
// What the summary has a row for.
const ROWS =
  TEST === 'outage'
    ? PHASES.map(([name]) => `phase:${name}`)
    : Object.keys(scenarios)
        .filter((name) => name !== 'page')
        .map((name) => `scenario:${name}`);

function passMarks() {
  // k6 only reports a metric for one row when it has a mark, so each gets one that always holds.
  const marks = {};
  for (const row of ROWS) {
    marks[`page_ready{${row}}`] = ['max>=0'];
    marks[`visits_with_trouble{${row}}`] = ['rate>=0'];
    for (const { name } of Object.values(answers)) marks[`${name}{${row}}`] = ['count>=0'];
  }
  const quick = `p(95)<${PAGE_WITHIN_MS}`;
  const calm = `rate<${TROUBLE_SHARE}`;
  const good = (row) => {
    marks[`page_ready{${row}}`] = [quick];
    marks[`visits_with_trouble{${row}}`] = [calm];
  };
  switch (TEST) {
    case 'rising':
    case 'capacity':
      for (const row of ROWS) {
        const stop = { abortOnFail: true, delayAbortEval: '10s' };
        marks[`page_ready{${row}}`] = [{ threshold: quick, ...stop }];
        marks[`visits_with_trouble{${row}}`] = [{ threshold: calm, ...stop }];
      }
      marks.dropped_iterations = [{ threshold: 'count<100', abortOnFail: true }];
      break;
    case 'busy':
      // Later steps may be told that the service is busy, but never anything worse.
      for (const row of ROWS.slice(0, 3)) good(row);
      marks.answers_failed = ['count==0'];
      marks.page_ready = [quick];
      break;
    case 'greedy':
      good('scenario:before');
      good('scenario:during');
      marks['answers_refused{scenario:greedy}'] = ['count>0'];
      break;
    case 'outage':
      good('phase:normal');
      good('phase:recovered');
      // Everyone keeps getting weather, if need be an older copy.
      marks.visits_with_trouble = [calm];
      marks['answers_out_of_date{phase:down}'] = ['count>0'];
      marks['answers_out_of_date{phase:recovered}'] = ['count==0'];
      marks.page_cards_without_weather = ['count==0'];
      break;
    case 'soak':
      good('scenario:visitors');
      break;
  }
  return marks;
}

export const options = {
  scenarios,
  thresholds: passMarks(),
  // The page asks for all its cities at once.
  batch: 40,
  batchPerHost: 40,
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
};

const between = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const city = (number) => search(`Testville ${number}`, 1)[0];
const weatherUrl = ({ latitude, longitude }) =>
  `${API}/weather?latitude=${latitude}&longitude=${longitude}`;
// One name for all addresses, so the dashboard doesn't get a line for each city.
const asVisitor = (address, name) => ({
  headers: { 'x-origin-secret': SECRET, 'x-visitor-ip': address },
  tags: { name },
});
const newAddress = () => `10.${between(0, 255)}.${between(0, 255)}.${between(1, 254)}`;

/** Counts an answer and says whether it holds weather. */
function count({ status, body }, tags) {
  let kind = 'failed';
  if (status === 200) kind = body.includes('"stale":true') ? 'stale' : 'current';
  else if (status === 503) kind = 'busy';
  else if (status === 429) kind = 'refused';
  answers[kind].add(1, tags);
  return status === 200;
}

const phaseTags = () => {
  if (TEST !== 'outage') return {};
  const seconds = (Date.now() - exec.scenario.startTime) / 1000;
  const [name] = PHASES.find(([, end]) => seconds < end) ?? PHASES[PHASES.length - 1];
  return { phase: name };
};

export function setup() {
  // Like load.js: search for a name nobody used, and look for that search at the fake.
  const probe = `probe-${Date.now()}`;
  http.get(`${API}/cities?q=${probe}`, asVisitor('192.0.2.2', 'probe'));
  const { recent } = http.get(`${FAKE}/control`).json();
  if (!recent.some(({ url }) => url.includes(probe))) {
    exec.test.abort('The backend does not use the fake Open-Meteo.');
  }
  if (TEST === 'outage' || TEST === 'capacity') {
    // Only a city that was loaded before the outage has an older copy to show.
    for (let n = 0; n < VISITS[TEST].popular; n++) {
      // Not from one address, which may only cause 30 new forecasts a minute.
      http.get(weatherUrl(city(FIRST_POPULAR + n)), asVisitor(newAddress(), 'warm up'));
    }
  }
}

/** Someone opens the page: the featured list first, then the weather of every city at once. */
export function visit() {
  const { popular, rare } = VISITS[TEST];
  const tags = phaseTags();
  const address = newAddress();
  const started = Date.now();
  const list = http.get(`${API}/locations`, asVisitor(address, '/api/locations'));
  if (list.status !== 200) {
    answers.failed.add(1, tags);
    trouble.add(true, tags);
    return;
  }
  const own = new Set();
  for (let n = between(0, MAX_OWN); n > 0; n--) {
    own.add(
      Math.random() < rare
        ? between(FIRST_RARE, LAST_CITY)
        : between(FIRST_POPULAR, FIRST_POPULAR + popular - 1),
    );
  }
  const weather = asVisitor(address, '/api/weather');
  const places = [...[...own].map(city), ...list.json()];
  const responses = http.batch(places.map((place) => ['GET', weatherUrl(place), null, weather]));
  const complete = responses.map((response) => count(response, tags)).every(Boolean);
  pageReady.add(Date.now() - started, tags);
  trouble.add(!complete, tags);
}

/** One address that keeps asking for cities nobody has asked for. */
export function greedy() {
  const number = FIRST_RARE + (exec.scenario.iterationInTest % (LAST_CITY - FIRST_RARE));
  count(http.get(weatherUrl(city(number)), asVisitor('198.51.100.1', '/api/weather')));
}

export function faults() {
  let now = 0;
  for (const [name, end, forecast] of PHASES) {
    http.patch(`${FAKE}/control`, JSON.stringify({ forecast }), { tags: { name: 'control' } });
    console.log(`Open-Meteo: ${name}`);
    sleep(end - now);
    now = end;
  }
}

/** One real page that stays open and is refreshed every 10 seconds. */
export async function watch() {
  const seconds = Number(__ENV.WATCH_SECONDS);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const started = Date.now();
  let before = '';
  let shots = 0;
  try {
    await page.goto(PAGE);
    const saved = [FIRST_POPULAR, FIRST_POPULAR + 1, FIRST_POPULAR + 2].map(city).map((place) => ({
      placeId: place.id,
      name: place.name,
      region: place.admin1,
      country: place.country,
      latitude: place.latitude,
      longitude: place.longitude,
    }));
    await page.evaluate((places) => localStorage.setItem('weather-cities', places), JSON.stringify(saved));
    await page.reload();
    await page.waitForTimeout(3000);
    while (Date.now() - started < (seconds - 10) * 1000) {
      const seen = await page.evaluate(() => ({
        cards: document.querySelectorAll('.w-card').length,
        weather: document.querySelectorAll('.w-card .w-temp').length,
        stale: document.querySelectorAll('.w-card .w-stale').length,
      }));
      pageChecks.add(1);
      cardsWithoutWeather.add(seen.cards ? seen.cards - seen.weather : 1);
      cardsOutOfDate.add(seen.stale);
      const now = `${seen.cards} cities, ${seen.weather} with weather, ${seen.stale} out of date`;
      if (now !== before) {
        const at = Math.round((Date.now() - started) / 1000);
        console.log(`Page after ${at} s: ${now}`);
        await page.screenshot({ path: `results/${TEST}/page-${++shots}-after-${at}s.png` });
        before = now;
      }
      await page.evaluate(() => document.querySelector('.topbar-end .btn')?.click());
      await page.waitForTimeout(10_000);
    }
  } finally {
    await page.close();
  }
}

export function handleSummary({ metrics, state }) {
  const value = (name, key) => metrics[name]?.values[key] ?? 0;
  const seconds = state.testRunDurationMs / 1000;
  const table = [
    ['', 'visits', 'page ready, half', '95%', 'current', 'out of date', 'busy', 'refused', 'failed', 'visits with trouble'],
  ];
  const skipped = [];
  for (const row of ROWS) {
    const of = (name, key) => value(`${name}{${row}}`, key);
    const count = Object.values(answers).map(({ name }) => String(of(name, 'count')));
    const seen = of('visits_with_trouble', 'passes') + of('visits_with_trouble', 'fails');
    if (!seen && count.every((text) => text === '0')) {
      skipped.push(`{${row}}`); // The test stopped before this step.
      continue;
    }
    table.push([
      row.split(':')[1],
      String(seen),
      seen ? `${Math.round(of('page_ready', 'med'))} ms` : '-',
      seen ? `${Math.round(of('page_ready', 'p(95)'))} ms` : '-',
      ...count,
      seen ? `${(100 * of('visits_with_trouble', 'rate')).toFixed(1)}%` : '-',
    ]);
  }
  const widths = table[0].map((_, column) => Math.max(...table.map((cells) => cells[column].length)));
  const lines = table.map((cells) => cells.map((text, column) => text.padEnd(widths[column])).join('  '));

  const marks = [];
  for (const [name, { thresholds = {} }] of Object.entries(metrics)) {
    if (skipped.some((row) => name.endsWith(row))) continue;
    for (const [mark, { ok }] of Object.entries(thresholds)) {
      if (!/>=0$/.test(mark)) marks.push(`${ok ? '✓' : '✗'} ${name}: ${mark}`);
    }
  }
  const total = value('http_reqs', 'count');
  const text = [
    '',
    ...lines,
    '',
    `${total} requests in ${Math.round(seconds)} s. Visits k6 had no room to start: ${value('dropped_iterations', 'count')}`,
    ...(metrics.page_checks
      ? [`Chrome page: ${value('page_checks', 'count')} looks, ${value('page_cards_without_weather', 'count')} cards without weather, ${value('page_cards_out_of_date', 'count')} out of date`]
      : []),
    '',
    ...marks,
    '',
  ].join('\n');
  return {
    stdout: text,
    [`results/${TEST}/summary.txt`]: text,
    [`results/${TEST}/summary.json`]: JSON.stringify(metrics, null, 2),
  };
}
