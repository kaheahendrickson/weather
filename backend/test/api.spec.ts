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
import { Database } from '../src/database.js';
import { LocationsService } from '../src/locations/locations.service.js';
import { SharedCache } from '../src/open-meteo/shared-cache.js';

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
  'New York': [
    town(20, 'New York', { name: 'New York', population: 8_804_190 }),
    town(21, 'Nebraska', { name: 'York', population: 7_864 }),
    town(22, 'Indiana', { name: 'Florence', population: 80 }),
    town(23, 'Minnesota', { name: 'New York Mills', population: 1_199 }),
  ],
  nyc: [
    town(20, 'New York', { name: 'New York', population: 8_804_190 }),
    town(24, 'Dalarna', { name: 'Nyckelby' }),
    town(25, 'Skåne', { name: 'Lund' }),
  ],
  '96813': [town(12, 'Hawaii', { name: 'Honolulu' }), town(26, 'Hawaii', { name: 'Nuuanu' })],
  'sao paulo, brazil': [
    town(27, 'São Paulo', { name: 'São Paulo', population: 11_451_245 }),
    town(28, 'Amazonas', { name: 'São Paulo de Olivença' }),
    town(29, 'Bahia', { name: 'Itabuna' }),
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
/** By hour from midnight. The rest are 5%. */
const HOURLY_CHANCE: Record<number, number> = { 1: 90, 9: 60, 10: 40, 11: 30, 24: 20, 26: 70 };
const FORECAST = {
  utc_offset_seconds: -21600,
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
    cloud_cover_mean: [95, 80],
  },
  // Chicago's first two days. Each value is for the hour that ends then.
  hourly: {
    time: Array.from({ length: 48 }, (_, hour) =>
      new Date(Date.UTC(2026, 0, 5, hour)).toISOString().slice(0, 16),
    ),
    precipitation_probability: Array.from({ length: 48 }, (_, hour) => HOURLY_CHANCE[hour] ?? 5),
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
const featured = () => app.get(LocationsService);
const add = async (name: string, placeId?: number) => (await featured().add(name, placeId)).added;
const weatherUrl = ({ latitude, longitude }: { latitude: number; longitude: number }) =>
  `/api/weather?latitude=${latitude}&longitude=${longitude}`;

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
  const added = await add('Chicago');
  expect(added).toMatchObject({ placeId: 4887398, region: 'Illinois' });
  expect((await api().get('/api/locations').expect(200)).body).toEqual([added]);

  featured().remove(added.id);
  await api().get('/api/locations').expect(200, []);
  expect(() => featured().remove(added.id)).toThrow('isn’t featured');
  await add('Chicago');
  expect(featured().list()).toHaveLength(1);
});

test('the API cannot change the featured cities', async () => {
  const { id } = await add('Chicago');
  await api().post('/api/locations').send({ query: 'Springfield' }).expect(404);
  await api().delete(`/api/locations/${id}`).expect(404);
  expect(featured().list()).toHaveLength(1);
});

test('suggests only towns, with known populations first', async () => {
  const { body } = await api().get('/api/cities').query({ q: 'Honolulu' }).expect(200);
  expect(body.map((place: { placeId: number }) => place.placeId)).toEqual([12, 16, 11, 15, 17]);
});

test.each([
  ['New York', [20, 23]],
  ['nyc', [20, 24]],
  ['96813', [12, 26]],
  ['sao paulo, brazil', [27, 28]],
])('leaves out unrelated places for %s', async (q, expected) => {
  const { body } = await api().get('/api/cities').query({ q }).expect(200);
  expect(body.map((place: { placeId: number }) => place.placeId)).toEqual(expected);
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

test('drops cities that an earlier version only hid', async () => {
  const { id } = await add('Chicago');
  app.get(Database).exec('ALTER TABLE locations ADD COLUMN removed INTEGER NOT NULL DEFAULT 0');
  app.get(Database).exec(`UPDATE locations SET removed = 1 WHERE id = ${id}`);
  await add('Springfield');
  await app.close();
  await start();
  expect(featured().list().map(({ name }) => name)).toEqual(['Springfield']);
  await add('Chicago');
});

test('keeps saved cities after a restart', async () => {
  await add('Chicago');
  await app.close();
  await start();
  const { body } = await api().get('/api/locations');
  expect(body).toHaveLength(1);
});

test('uses the top match unless one is picked', async () => {
  const { added, others } = await featured().add('Springfield');
  expect(added.region).toBe('Missouri');
  expect(others.map(({ placeId }) => placeId)).toEqual([2]);
  expect((await add('Springfield', 2)).region).toBe('Illinois');
});

test('rejects unknown cities and ones already saved', async () => {
  await add('Chicago');
  await expect(add('Chicago')).rejects.toThrow(
    'Chicago, Illinois, United States is already a featured city.',
  );
  await expect(add('Nowhereville')).rejects.toThrow('No city matches');
  await expect(add('Chicago', 999)).rejects.toThrow('No city matches');
});

test('a blank search asks nobody', async () => {
  await api().get('/api/cities').query({ q: ' ' }).expect(200, []);
  expect(upstream).not.toHaveBeenCalled();
});

test('reshapes the weather for the frontend', async () => {
  const { body } = await api().get(weatherUrl(await add('Chicago'))).expect(200);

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
    precipitationKind: 'rain',
  });
  expect(body.utcOffsetSeconds).toBe(-21600);
  const sent = new URL(upstream.mock.lastCall![0]).searchParams;
  expect([sent.get('latitude'), sent.get('longitude')]).toEqual(['41.85', '-87.65']);
});

test.each<[string, number, number, number, object]>([
  ['likely drizzle', 51, 60, 48, { weatherCode: 51, precipitationKind: 'rain' }],
  ['unlikely drizzle on a clear day', 51, 8, 10, { weatherCode: 1 }],
  ['unlikely drizzle under some cloud', 51, 8, 48, { weatherCode: 2, description: 'Partly cloudy' }],
  ['unlikely snow on a grey day', 71, 12, 90, { weatherCode: 3, precipitationKind: 'snow' }],
  ['fog', 45, 5, 48, { weatherCode: 45 }],
])('shows a day with %s', async (_, code, chance, cloud, expected) => {
  const url = weatherUrl(await add('Chicago'));
  const daily = {
    ...FORECAST.daily,
    weather_code: [code, code],
    precipitation_probability_max: [chance, chance],
    cloud_cover_mean: [cloud, cloud],
  };
  forecast = () => Response.json({ ...FORECAST, daily });
  const { body } = await api().get(url).expect(200);
  expect(body.daily[1]).toMatchObject(expected);
});

test.each<[string, () => Response]>([
  ['a network failure', () => { throw new TypeError('fetch failed'); }],
  ['a server error', () => new Response('', { status: 500 })],
  ['a body that is not JSON', () => new Response('not json')],
  ['a body with missing fields', () => Response.json({ current: {} })],
])('answers 502 on %s', async (_, failure) => {
  const url = weatherUrl(await add('Chicago'));
  forecast = failure;
  const { body } = await api().get(url).expect(502);
  expect(body.message).toContain('weather service');
});

describe('shared weather cache', () => {
  const MINUTE = 60_000;
  const START = Date.parse('2026-01-05T15:00:00Z');
  const at = (minutes: number) => vi.setSystemTime(START + minutes * MINUTE);
  const down = () => new Response('', { status: 503 });
  let url: string;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at(0);
    url = weatherUrl(await add('Chicago'));
    upstream.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('serves the same copy for 15 minutes, then fetches a new one', async () => {
    const first = (await api().get(url).expect(200)).body;
    expect(first).toMatchObject({ fetchedAt: '2026-01-05T15:00:00.000Z', stale: false });
    at(14.9);
    expect((await api().get(url)).body).toEqual(first);
    expect(upstream).toHaveBeenCalledTimes(1);
    at(15);
    expect((await api().get(url)).body.fetchedAt).toBe('2026-01-05T15:15:00.000Z');
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  test('counts only the rest of today in the chance of rain, also in an older copy', async () => {
    const chance = async () => (await api().get(url).expect(200)).body.daily[0].precipitationChance;
    expect(await chance()).toBe(40);
    forecast = down;
    at(59.9);
    expect(await chance()).toBe(40);
    // It is 10:00, so the hour with 40% is over.
    at(60);
    expect(await chance()).toBe(30);
    at(120);
    // Only the hour up to midnight stands out, and tomorrow's 70% doesn't count.
    expect(await chance()).toBe(20);
  });

  test('an older copy moves on to the new day at midnight', async () => {
    at(14 * 60); // 23:00
    const chance = async () => (await api().get(url).expect(200)).body.daily[0].precipitationChance;
    expect(await chance()).toBe(20);
    forecast = down;
    at(15 * 60 + 30); // 0:30
    expect(await chance()).toBe(70);
  });

  test('an unknown chance of rain stays unknown', async () => {
    const hourly = {
      time: FORECAST.hourly.time,
      precipitation_probability: FORECAST.hourly.time.map(() => null),
    };
    forecast = () => Response.json({ ...FORECAST, hourly });
    const { body } = await api().get(url).expect(200);
    expect(body.daily[0].precipitationChance).toBeNull();
  });

  test('requests at the same moment share one call', async () => {
    let answer!: () => void;
    const waiting = new Promise<void>((resolve) => (answer = resolve));
    upstream.mockImplementationOnce(async () => {
      await waiting;
      return Response.json(FORECAST);
    });
    const requests = Promise.all([1, 2, 3].map(() => api().get(url).expect(200)));
    await vi.waitFor(() => expect(upstream).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    answer();
    await requests;
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  test('each city has its own copy', async () => {
    const other = weatherUrl(await add('Springfield'));
    upstream.mockClear();
    await api().get(url);
    await api().get(other);
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  test('falls back to an older copy, and retries after 10 seconds', async () => {
    await api().get(url);
    forecast = down;
    at(20);
    const { body } = await api().get(url).expect(200);
    expect(body).toMatchObject({ fetchedAt: '2026-01-05T15:00:00.000Z', stale: true });
    at(20.1);
    expect((await api().get(url)).body.stale).toBe(true);
    expect(upstream).toHaveBeenCalledTimes(2);

    forecast = () => Response.json(FORECAST);
    at(20.2);
    expect((await api().get(url)).body).toMatchObject({
      fetchedAt: '2026-01-05T15:20:12.000Z',
      stale: false,
    });
  });

  test('does not serve a copy that is 3 hours old', async () => {
    await api().get(url);
    forecast = down;
    at(180);
    await api().get(url).expect(502);
  });

  test('does not remember a failure when there is no copy', async () => {
    forecast = down;
    await api().get(url).expect(502);
    forecast = () => Response.json(FORECAST);
    await api().get(url).expect(200);
  });

  test('reuses a search for a day, also when a suggestion is added', async () => {
    const search = () => api().get('/api/cities').query({ q: 'Springfield' }).expect(200);
    await search();
    await search();
    await add('springfield', 2);
    expect(upstream).toHaveBeenCalledTimes(1);
    at(24 * 60);
    await search();
    expect(upstream).toHaveBeenCalledTimes(2);
  });
});

test('the cache drops the least recently used entry when it is full', async () => {
  const cache = new SharedCache<string>({ name: 'test', freshMs: 60_000, fallbackMs: 60_000, retryMs: 0, maxEntries: 2 });
  const load = vi.fn(async () => 'value');
  for (const key of ['a', 'b', 'a', 'c', 'a']) await cache.get(key, load);
  expect(load).toHaveBeenCalledTimes(3);
  await cache.get('b', load);
  expect(load).toHaveBeenCalledTimes(4);
});
