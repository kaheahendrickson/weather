// Runs one stress test: starts a fake Open-Meteo, a backend with an empty database and the page,
// points k6 at them, and stops everything afterwards. Nothing here can reach the real Open-Meteo
// or the live app, because every address is on this computer and is chosen here.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { createPageServer } from './page-server.js';

const TESTS = {
  rising: { about: 'More and more visitors, without limits, until answers get slow', limits: false },
  capacity: { about: 'The same with the live limits, for cities that are already saved', limits: true },
  busy: { about: 'More and more visitors, with the live limits', limits: true, page: true },
  greedy: { about: 'One visitor asks for far too much', limits: true },
  outage: { about: 'Open-Meteo gets slow, then goes down', limits: true, page: true, cacheSeconds: 20 },
  soak: { about: 'Steady visitors for an hour', limits: true },
};
const LIVE_CACHE_SECONDS = 15 * 60;
const FEATURED_CITIES = 10;
const PORTS = { fake: 8110, backend: 8011, page: 5184 };
const DASHBOARD_PORT = 4318;
const MEMORY_EVERY_MS = 10_000;
// k6 exits with this when a pass mark was missed.
const MARKS_MISSED = 99;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { minutes: { type: 'string', default: '60' }, rates: { type: 'string', default: '' } },
});
const [name] = positionals;
const test = Object.hasOwn(TESTS, name ?? '') ? TESTS[name] : undefined;
if (!test || positionals.length > 1) {
  const list = Object.entries(TESTS).map(([key, { about }]) => `  ${key.padEnd(9)} ${about}`);
  console.error(`Usage: npm run stress -- <test>\n\n${list.join('\n')}

  --minutes 60        how long soak runs
  --rates 50,100,200  visits a second in each step of rising, capacity and busy`);
  process.exit(1);
}

const root = join(import.meta.dirname, '..');
const backend = join(root, 'backend');
const frontend = join(root, 'frontend');
const results = join(import.meta.dirname, 'results', name);
const k6 = process.env.K6 ?? 'k6';
const work = mkdtempSync(join(tmpdir(), 'weather-stress-'));
const secret = randomBytes(16).toString('hex');
const running = [];

const isOpen = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1');
    socket.on('connect', () => resolve(true)).on('error', () => resolve(false));
    socket.on('connect', () => socket.destroy());
  });

function start(command, args, options) {
  const child = spawn(command, args, { stdio: ['ignore', 'inherit', 'inherit'], ...options });
  running.push(child);
  return child;
}

async function untilOpen(port, child, what) {
  for (let tries = 0; tries < 150; tries++) {
    if (child.exitCode !== null) throw new Error(`The ${what} stopped while starting.`);
    if (await isOpen(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`The ${what} didn't start.`);
}

async function stopAll() {
  for (const child of running) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    child.kill('SIGTERM');
    const stubborn = setTimeout(() => child.kill('SIGKILL'), 5000);
    await once(child, 'exit');
    clearTimeout(stubborn);
  }
  rmSync(work, { recursive: true, force: true });
}

const megabytes = (pid) =>
  Math.round(Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' })) / 1024);

/** The backend's memory over the run. It passes when it stops growing after the first quarter. */
function reportMemory(samples) {
  if (samples.length < 8) return true;
  const quarter = Math.floor(samples.length / 4);
  const average = (list) => Math.round(list.reduce((sum, mb) => sum + mb, 0) / list.length);
  const quarters = [0, 1, 2, 3].map((n) => average(samples.slice(n * quarter, (n + 1) * quarter)));
  console.log(`Backend memory, average in each quarter of the run: ${quarters.join(', ')} MB`);
  if (name !== 'soak') return true;
  const steady = quarters[3] <= quarters[1] * 1.25;
  console.log(steady ? '✓ memory stays level' : '✗ memory keeps growing');
  return steady;
}

async function main() {
  if (spawnSync(k6, ['version']).error) {
    throw new Error('k6 is missing. See stress/README.md, or set K6 to where it is.');
  }
  for (const [what, port] of Object.entries(PORTS)) {
    if (await isOpen(port)) throw new Error(`Port ${port}, for the ${what}, is taken.`);
  }
  rmSync(results, { recursive: true, force: true });
  mkdirSync(results, { recursive: true });

  const build = (folder) => {
    if (!existsSync(join(folder, 'node_modules'))) throw new Error(`Run "npm ci" in ${folder} first.`);
    execFileSync('npm', ['run', 'build', '--silent'], { cwd: folder, stdio: 'inherit' });
  };
  build(backend);
  if (test.page) build(frontend);

  // Settings from this shell, such as those for Grafana Cloud, must not reach the test.
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(OTEL_|K6_OTEL_|K6_CLOUD_)/.test(key)),
  );
  clean.NODE_NO_WARNINGS = '1'; // Node warns about SQLite at every start.
  const measured = await isOpen(DASHBOARD_PORT);
  console.log(measured ? 'Charts: http://localhost:3000/d/weather' : 'The dashboard is off, so there are no charts.');

  const fake = start('node', ['main.js'], {
    cwd: join(root, 'fake-open-meteo'),
    env: { ...clean, HOST: '127.0.0.1', PORT: String(PORTS.fake), CONTROL_TOKEN: '' },
  });
  await untilOpen(PORTS.fake, fake, 'fake Open-Meteo');

  const settings = {
    ...clean,
    PORT: String(PORTS.backend),
    WEATHER_DB: join(work, 'weather.db'),
    OPEN_METEO_URL: `http://127.0.0.1:${PORTS.fake}`,
    WEATHER_CACHE_SECONDS: String(test.cacheSeconds ?? LIVE_CACHE_SECONDS),
    ORIGIN_SECRET: secret,
    VISITOR_IP_HEADER: 'x-visitor-ip',
  };
  // Without limits, so that these searches don't use up the test's allowance.
  for (let number = 1; number <= FEATURED_CITIES; number++) {
    execFileSync('node', ['dist/featured', 'add', `Testville ${number}`], {
      cwd: backend,
      env: { ...settings, LIMITS: 'off' },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  }
  const log = openSync(join(results, 'backend.log'), 'w');
  const api = start('node', [...(measured ? ['--import', './dist/telemetry.js'] : []), 'dist/main'], {
    cwd: backend,
    env: {
      ...settings,
      LIMITS: test.limits ? 'on' : 'off',
      NODE_ENV: 'production',
      OTEL_METRIC_EXPORT_INTERVAL: '5000',
      OTEL_RESOURCE_ATTRIBUTES: 'service.instance.id=stress',
    },
    // Thousands of expected warnings during an outage would hide the results.
    stdio: ['ignore', log, log],
  });
  await untilOpen(PORTS.backend, api, 'backend');

  let page;
  if (test.page) {
    page = createPageServer({
      folder: join(frontend, 'dist'),
      backendPort: PORTS.backend,
      headers: { 'x-origin-secret': secret, 'x-visitor-ip': '192.0.2.1' },
    });
    page.listen(PORTS.page, '127.0.0.1');
    await once(page, 'listening');
  }

  const memory = [];
  const sampler = setInterval(() => memory.push(megabytes(api.pid)), MEMORY_EVERY_MS);
  const load = start(
    k6,
    ['run', '--quiet', '--no-usage-report', ...(measured ? ['--out', 'opentelemetry'] : []), 'tests.js'],
    {
      cwd: import.meta.dirname,
      stdio: ['ignore', 'inherit', 'pipe'],
      env: {
        ...clean,
        TEST: name,
        SECRET: secret,
        MINUTES: values.minutes,
        RATES: values.rates,
        FAKE_PORT: String(PORTS.fake),
        BACKEND_PORT: String(PORTS.backend),
        PAGE_PORT: String(PORTS.page),
        K6_OTEL_EXPORTER_PROTOCOL: 'http/protobuf',
        K6_OTEL_HTTP_EXPORTER_ENDPOINT: `127.0.0.1:${DASHBOARD_PORT}`,
        K6_OTEL_HTTP_EXPORTER_INSECURE: 'true',
        K6_OTEL_METRIC_PREFIX: 'k6_',
        K6_OTEL_EXPORT_INTERVAL: '5s',
      },
    },
  );
  // k6 prints this for every visitor when it stops early.
  createInterface({ input: load.stderr }).on('line', (line) => {
    if (!line.includes('context is done before all')) console.error(line);
  });
  const [code] = await once(load, 'close');
  clearInterval(sampler);
  page?.close();
  page?.closeAllConnections();
  if (api.exitCode !== null) {
    throw new Error(`The backend crashed during the test. See ${join(results, 'backend.log')}.`);
  }

  writeFileSync(join(results, 'memory.json'), JSON.stringify({ everyMs: MEMORY_EVERY_MS, megabytes: memory }));
  const steady = reportMemory(memory);
  console.log(`Details: ${results}`);
  if (code !== 0 && code !== MARKS_MISSED) throw new Error(`k6 stopped with code ${code}.`);
  // These end when a mark is missed. That is their result, not a failure.
  return steady && (code === 0 || name === 'rising' || name === 'capacity');
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => void stopAll().then(() => process.exit(130)));
}
try {
  if (!(await main())) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await stopAll();
}
