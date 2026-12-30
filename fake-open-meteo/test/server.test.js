import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { createFake } from '../server.js';

let server;
let base;

async function start(options) {
  server = createFake(options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}
function stop() {
  server.close();
  server.closeAllConnections();
}
beforeEach(() => start());
afterEach(stop);

const json = async (path, options) => (await fetch(base + path, options)).json();
const change = (body) => fetch(`${base}/control`, { method: 'PATCH', body: JSON.stringify(body) });
const FORECAST = '/v1/forecast?latitude=41.85&longitude=-87.65&current=temperature_2m,is_day&daily=weather_code&timezone=auto&forecast_days=5';

test('finds places like Open-Meteo does', async () => {
  const { results } = await json('/v1/search?name=springfield&count=2');
  assert.deepEqual(results.map(({ admin1 }) => admin1), ['Missouri', 'Illinois']);
  assert.equal((await json('/v1/search?name=sao%20paulo')).results[0].name, 'São Paulo');
  assert.equal((await json('/v1/search?name=Testville%209999')).results[0].name, 'Testville 9999');
  assert.equal('results' in (await json('/v1/search?name=Nowhereville')), false);
  assert.equal('results' in (await json('/v1/search?name=Testville%2010001')), false);
});

test('makes a repeatable forecast with the requested fields', async () => {
  const first = await json(FORECAST);
  assert.equal(first.timezone, 'America/Chicago');
  assert.ok([-18000, -21600].includes(first.utc_offset_seconds));
  assert.match(first.current.time, /^\d{4}-\d\d-\d\dT\d\d:(00|15|30|45)$/);
  assert.deepEqual(Object.keys(first.current), ['time', 'interval', 'temperature_2m', 'is_day']);
  assert.equal(first.daily.time.length, 5);
  assert.equal(first.daily.time[0], first.current.time.slice(0, 10));
  assert.deepEqual((await json(FORECAST)).daily, first.daily);

  const rain = await json(
    '/v1/forecast?latitude=41.85&longitude=-87.65&daily=precipitation_probability_max&hourly=precipitation_probability&timezone=auto&forecast_days=2',
  );
  const { time, precipitation_probability: chances } = rain.hourly;
  assert.equal(time.length, 48);
  assert.equal(time[25], `${rain.daily.time[1]}T01:00`);
  assert.equal(Math.max(...chances.slice(0, 24)), rain.daily.precipitation_probability_max[0]);
});

test('refuses what it does not support', async () => {
  for (const path of [
    '/v1/forecast?latitude=95&longitude=0',
    '/v1/forecast?longitude=0',
    '/v1/forecast?latitude=1&longitude=1&current=made_up',
    '/v1/forecast?latitude=1&longitude=1&wind_speed_unit=mph',
    '/v1/search?name=Paris&count=0',
  ]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 400, path);
    assert.equal((await response.json()).error, true);
  }
  assert.equal((await fetch(`${base}/v1/other`)).status, 404);
});

test('delays one endpoint and not the other', async () => {
  await change({ forecast: { delayMs: 200 } });
  const time = async (path) => {
    const start = performance.now();
    await json(path);
    return performance.now() - start;
  };
  assert.ok((await time(FORECAST)) >= 195);
  assert.ok((await time('/v1/search?name=Paris')) < 150);
});

test('simulates each kind of failure', async () => {
  await change({ all: { failure: 'error', status: 429 } });
  assert.equal((await fetch(base + FORECAST)).status, 429);
  assert.equal((await fetch(`${base}/v1/search?name=Paris`)).status, 429);

  await change({ all: { failure: 'disconnect' } });
  await assert.rejects(fetch(base + FORECAST));

  await change({ all: { failure: 'cut-off' } });
  const cut = await fetch(base + FORECAST);
  assert.equal(cut.status, 200);
  await assert.rejects(cut.text());

  await change({ all: { failure: 'bad-json' } });
  await assert.rejects(json(FORECAST), SyntaxError);

  await change({ all: { failure: 'wrong-shape' } });
  assert.deepEqual(await json(FORECAST), { current: {} });

  await change({ all: { failure: 'hang' } });
  await assert.rejects(fetch(base + FORECAST, { signal: AbortSignal.timeout(100) }), {
    name: 'TimeoutError',
  });

  const { settings, stats } = await json('/control/reset', { method: 'POST' });
  assert.equal(settings.forecast.failure, 'none');
  assert.equal(stats.forecast.requests, 0);
  assert.equal((await fetch(base + FORECAST)).status, 200);
});

test('fails only a share of requests', async () => {
  await change({ forecast: { failure: 'error', failureRate: 0.5 } });
  const statuses = await Promise.all(
    Array.from({ length: 200 }, async () => (await fetch(base + FORECAST)).status),
  );
  const failed = statuses.filter((status) => status === 503).length;
  assert.ok(failed > 50 && failed < 150, `${failed} of 200 failed`);
  const { stats } = await json('/control');
  assert.deepEqual(stats.forecast.outcomes, { error: failed, ok: 200 - failed });
  assert.equal(stats.forecast.inProgress, 0);
});

test('a disruption can end by itself', async () => {
  await change({ forecast: { failure: 'error', forSeconds: 1 } });
  assert.equal((await fetch(base + FORECAST)).status, 503);
  await new Promise((resolve) => setTimeout(resolve, 1050));
  assert.equal((await fetch(base + FORECAST)).status, 200);
  assert.equal((await json('/control')).settings.forecast.endsAt, null);
});

test('refuses invalid controls and changes nothing', async () => {
  for (const body of [
    null,
    [],
    { other: {} },
    { all: 1 },
    { all: { delayMs: 5, delay: 5 } },
    { search: { delayMs: 5 }, forecast: { failure: 'explode' } },
    { all: { delayMs: -1 } },
    { all: { status: 200 } },
  ]) {
    assert.equal((await change(body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await fetch(`${base}/control`, { method: 'PATCH', body: '{' })).status, 400);
  const { settings } = await json('/control');
  assert.equal(settings.search.delayMs, 0);
});

test('a token protects the controls', async () => {
  stop();
  await start({ token: 'secret' });
  assert.equal((await fetch(`${base}/control`)).status, 401);
  assert.equal((await fetch(`${base}/control/reset`, { method: 'POST' })).status, 401);
  const headers = { Authorization: 'Bearer secret' };
  assert.equal((await fetch(`${base}/control`, { headers })).status, 200);
  assert.equal((await fetch(base + FORECAST)).status, 200);
});
