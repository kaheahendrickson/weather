// The backend against the fake Open-Meteo service, over real HTTP on this machine.
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { once } from 'node:events';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { App } from 'supertest/types.js';
// @ts-expect-error The fake is plain JavaScript.
import { createFake } from '../../fake-open-meteo/server.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { LocationsService } from '../src/locations/locations.service.js';
import { readSettings } from '../src/open-meteo/settings.js';

let fake: Server;
let fakeUrl: string;
let app: INestApplication<App>;

async function start(cacheSeconds: string) {
  vi.stubEnv('WEATHER_CACHE_SECONDS', cacheSeconds);
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(module.createNestApplication<INestApplication<App>>());
  await app.init();
}

const api = () => request(app.getHttpServer());
const control = (body: object) =>
  fetch(`${fakeUrl}/control`, { method: 'PATCH', body: JSON.stringify(body) });
const add = async (name: string) => {
  const { latitude, longitude } = (await app.get(LocationsService).add(name)).added;
  return `/api/weather?latitude=${latitude}&longitude=${longitude}`;
};

beforeEach(async () => {
  Logger.overrideLogger(false);
  fake = createFake();
  await once(fake.listen(0, '127.0.0.1'), 'listening');
  fakeUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  vi.stubEnv('OPEN_METEO_URL', fakeUrl);
  vi.stubEnv('WEATHER_DB', ':memory:');
});

afterEach(async () => {
  await app?.close();
  fake.close();
  fake.closeAllConnections();
  vi.unstubAllEnvs();
});

test('the fake answers everything the backend asks for', async () => {
  await start('0');
  const cities = await api().get('/api/cities').query({ q: 'Honolulu' }).expect(200);
  // The fake also returns Honolulu Zoo, which is not a town.
  expect(cities.body).toHaveLength(1);

  const { body } = await api().get(await add('Chicago')).expect(200);
  expect(body.stale).toBe(false);
  expect(body.daily).toHaveLength(5);
  for (const value of [...Object.values(body.current), ...body.daily.flatMap(Object.values)]) {
    expect(value).not.toBeNull();
    expect(value).not.toBe('Unknown conditions');
  }
});

test.each(['error', 'disconnect', 'cut-off', 'bad-json', 'wrong-shape'])(
  'answers 502 on "%s", and recovers at once without a cache',
  async (failure) => {
    await start('0');
    const url = await add('Chicago');
    await api().get(url).expect(200);
    await control({ all: { failure } });
    await api().get(url).expect(502);
    await api().get('/api/cities').query({ q: 'Paris' }).expect(502);
    await control({ all: { failure: 'none' } });
    await api().get(url).expect(200);
  },
);

test('waits for a slow answer', async () => {
  await start('0');
  const url = await add('Chicago');
  await control({ forecast: { delayMs: 300 } });
  const started = performance.now();
  await api().get(url).expect(200);
  expect(performance.now() - started).toBeGreaterThan(290);
});

test('gives up on a service that never answers', { timeout: 15_000 }, async () => {
  await start('0');
  const url = await add('Chicago');
  await control({ forecast: { failure: 'hang' } });
  await api().get(url).expect(502);
});

test('a short cache shows the out-of-date copy, then recovers', async () => {
  await start('0.2');
  const url = await add('Chicago');
  await api().get(url).expect(200);
  await control({ forecast: { failure: 'error' } });
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect((await api().get(url).expect(200)).body.stale).toBe(true);
  await control({ forecast: { failure: 'none' } });
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect((await api().get(url).expect(200)).body.stale).toBe(false);
});

test('uses the real service by default, and never with a shortened cache', () => {
  expect(readSettings({}).forecastUrl).toBe('https://api.open-meteo.com/v1/forecast');
  expect(readSettings({}).cacheMs).toBeUndefined();
  expect(readSettings({}).limits).toBe(true);
  expect(() => readSettings({ LIMITS: 'off' })).toThrow('OPEN_METEO_URL');
  expect(() => readSettings({ WEATHER_CACHE_SECONDS: '0' })).toThrow('OPEN_METEO_URL');
  expect(() =>
    readSettings({ OPEN_METEO_URL: 'https://api.open-meteo.com', WEATHER_CACHE_SECONDS: '0' }),
  ).toThrow('fake');
  expect(() =>
    readSettings({ OPEN_METEO_URL: 'http://127.0.0.1:8100', WEATHER_CACHE_SECONDS: 'x' }),
  ).toThrow('0 or more');
});
