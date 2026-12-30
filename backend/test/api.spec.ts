// API tests. Open-Meteo is replaced by a fake fetch, so no network is used.
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

const CHICAGO = {
  id: 4887398,
  name: 'Chicago',
  feature_code: 'PPLA2',
  population: 2_746_388,
  admin1: 'Illinois',
  country: 'United States',
  latitude: 41.85,
  longitude: -87.65,
};
const town = (id: number, admin1: string, extra: object = {}) => ({
  id,
  name: 'Springfield',
  feature_code: 'PPL',
  admin1,
  latitude: 40,
  longitude: -90,
  ...extra,
});
const PLACES: Record<string, object[]> = {
  Chicago: [CHICAGO],
  Springfield: [
    town(1, 'Missouri', { population: 166_810 }),
    town(2, 'Illinois', { population: 116_565 }),
  ],
  Honolulu: [
    town(10, 'Island', { feature_code: 'ISL', population: 40 }),
    town(11, 'Small'),
    town(12, 'City', { feature_code: 'PPLA', population: 350_964 }),
    town(13, 'Zoo', { feature_code: 'PRK' }),
    town(14, 'Abandoned', { feature_code: 'PPLQ' }),
    town(15, 'Small'),
    town(16, 'Town', { population: 900 }),
    ...[17, 18, 19].map((id) => town(id, 'Small')),
  ],
};
const FORECAST = {
  current: {
    time: '2026-01-05T09:15',
    temperature_2m: -3.4,
    apparent_temperature: -9.1,
    relative_humidity_2m: 71,
    wind_speed_10m: 22.3,
    weather_code: 73,
    is_day: 1,
  },
  daily: {
    time: ['2026-01-05', '2026-01-06'],
    weather_code: [73, 3],
    temperature_2m_max: [-1, 2.5],
    temperature_2m_min: [-8, -4],
    precipitation_probability_max: [90, null],
  },
};

let app: INestApplication<App>;
let folder: string;
let forecast: () => Response;
const upstream = vi.fn(async (input: string) => {
  const url = new URL(input);
  if (url.hostname !== 'geocoding-api.open-meteo.com') return forecast();
  const results = PLACES[url.searchParams.get('name') ?? ''];
  return Response.json(results ? { results } : {});
});

async function start() {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(module.createNestApplication<INestApplication<App>>());
  await app.init();
}

const api = () => request(app.getHttpServer());
const add = (body: object) => api().post('/api/locations').send(body);

beforeEach(async () => {
  Logger.overrideLogger(false);
  folder = mkdtempSync(join(tmpdir(), 'weather-'));
  vi.stubEnv('WEATHER_DB', join(folder, 'test.db'));
  vi.stubGlobal('fetch', upstream.mockClear());
  forecast = () => Response.json(FORECAST);
  await start();
});

afterEach(async () => {
  await app.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true });
});

test('adds, lists and removes a city', async () => {
  const created = await add({ query: ' Chicago ' }).expect(201);
  expect(created.body).toMatchObject({ placeId: 4887398, region: 'Illinois' });
  await api().get('/api/locations').expect(200, [created.body]);

  const url = `/api/locations/${created.body.id}`;
  await api().delete(url).expect(204);
  await api().get('/api/locations').expect(200, []);
  await api().delete(url).expect(404);
});

test('suggests only towns, with known populations first', async () => {
  const { body } = await api().get('/api/cities').query({ q: 'Honolulu' }).expect(200);
  expect(body.map((place: { placeId: number }) => place.placeId)).toEqual([12, 16, 11, 15, 17]);
});

test('restores the latest removal to its old position', async () => {
  const chicago = (await add({ query: 'Chicago' })).body;
  const missouri = (await add({ query: 'Springfield' })).body;
  const illinois = (await add({ query: 'Springfield', placeId: 2 })).body;

  await api().delete(`/api/locations/${chicago.id}`).expect(204);
  await api().get(`/api/locations/${chicago.id}/weather`).expect(404);
  await api().post(`/api/locations/${chicago.id}/restore`).expect(200, chicago);
  await api().get('/api/locations').expect(200, [chicago, missouri, illinois]);

  // Only the latest removal can be undone, and only once.
  await api().delete(`/api/locations/${chicago.id}`);
  await api().delete(`/api/locations/${missouri.id}`);
  await api().post(`/api/locations/${chicago.id}/restore`).expect(404);
  await api().post(`/api/locations/${missouri.id}/restore`).expect(200);
  await api().post(`/api/locations/${missouri.id}/restore`).expect(404);
});

test('a removed city can be added again', async () => {
  const { id } = (await add({ query: 'Chicago' })).body;
  await api().delete(`/api/locations/${id}`);
  await add({ query: 'Chicago' }).expect(201);
  const { body } = await api().get('/api/locations');
  expect(body).toHaveLength(1);
});

test('opens a database written by the first version', async () => {
  await app.close();
  const path = join(folder, 'old.db');
  const old = new DatabaseSync(path);
  old.exec(`
    CREATE TABLE locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, place_id INTEGER NOT NULL UNIQUE,
      name TEXT NOT NULL, region TEXT, country TEXT,
      latitude REAL NOT NULL, longitude REAL NOT NULL
    );
    INSERT INTO locations VALUES (7, 1, 'Tokyo', 'Tokyo', 'Japan', 35.7, 139.7);
  `);
  old.close();
  vi.stubEnv('WEATHER_DB', path);
  await start();
  const { body } = await api().get('/api/locations');
  expect(body).toMatchObject([{ id: 7, name: 'Tokyo' }]);
});

test('keeps saved cities after a restart', async () => {
  await add({ query: 'Chicago' });
  await app.close();
  await start();
  const { body } = await api().get('/api/locations');
  expect(body).toHaveLength(1);
});

test('uses the top match unless one is picked', async () => {
  expect((await add({ query: 'Springfield' })).body.region).toBe('Missouri');
  expect((await add({ query: 'Springfield', placeId: 2 })).body.region).toBe('Illinois');
});

test('rejects a city that is already saved', async () => {
  await add({ query: 'Chicago' });
  const { body } = await add({ query: 'Chicago' }).expect(409);
  expect(body.message).toBe('Chicago, Illinois, United States is already on your list.');
});

test('rejects unknown and blank names', async () => {
  await add({ query: 'Nowhereville' }).expect(404);
  await add({ query: 'Chicago', placeId: 999 }).expect(404);

  upstream.mockClear();
  const { body } = await add({ query: '   ' }).expect(400);
  expect(body.message).toEqual(['Enter a city name.']);
  await add({}).expect(400);
  await api().get('/api/cities').query({ q: ' ' }).expect(200, []);
  expect(upstream).not.toHaveBeenCalled();
});

test('reshapes the weather for the frontend', async () => {
  const { id } = (await add({ query: 'Chicago' })).body;
  const { body } = await api().get(`/api/locations/${id}/weather`).expect(200);

  expect(body.current).toEqual({
    time: '2026-01-05T09:15',
    temperature: -3.4,
    feelsLike: -9.1,
    humidity: 71,
    windSpeed: 22.3,
    weatherCode: 73,
    description: 'Snow',
    isDay: true,
  });
  expect(body.daily[1]).toEqual({
    date: '2026-01-06',
    weatherCode: 3,
    description: 'Overcast',
    high: 2.5,
    low: -4,
    precipitationChance: null,
  });
  const sent = new URL(upstream.mock.lastCall![0]).searchParams;
  expect([sent.get('latitude'), sent.get('longitude')]).toEqual(['41.85', '-87.65']);
});

test.each<[string, () => Response]>([
  ['a network failure', () => { throw new TypeError('fetch failed'); }],
  ['a server error', () => new Response('', { status: 500 })],
  ['a body that is not JSON', () => new Response('not json')],
  ['a body with missing fields', () => Response.json({ current: {} })],
])('answers 502 on %s', async (_, failure) => {
  const { id } = (await add({ query: 'Chicago' })).body;
  forecast = failure;
  const { body } = await api().get(`/api/locations/${id}/weather`).expect(502);
  expect(body.message).toContain('weather service');
});

test('answers 404 for the weather of an unsaved city', async () => {
  await api().get('/api/locations/123/weather').expect(404);
});
