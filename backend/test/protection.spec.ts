// Limits and access. Open-Meteo is replaced by a fake fetch, so no network is used.
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { readAccessSettings } from '../src/access/access-settings.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { Database } from '../src/database.js';
import { featuredCommand } from '../src/locations/featured-command.js';
import { LocationsService } from '../src/locations/locations.service.js';
import { BusyException, CallBudget, Purpose } from '../src/open-meteo/call-budget.js';
import { Gate, OutageError, RefusedError } from '../src/open-meteo/gate.js';

const MINUTE = 60_000;
const START = Date.parse('2026-01-05T15:00:00Z');
const at = (minutes: number) => vi.setSystemTime(START + minutes * MINUTE);
const FORECAST = {
  utc_offset_seconds: -21600,
  current: { time: '2026-01-05T09:15', is_day: 1 },
  daily: {
    time: ['2026-01-05'],
    weather_code: [3],
    temperature_2m_max: [1],
    temperature_2m_min: [0],
    precipitation_probability_max: [0],
    cloud_cover_mean: [50],
  },
  hourly: { time: ['2026-01-05T10:00'], precipitation_probability: [0] },
};

let app: INestApplication<App>;
let folder: string;
let answer: () => Response;
/** Every name is a town of its own, with coordinates taken from the number in the name. */
const upstream = vi.fn(async (input: string) => {
  const url = new URL(input);
  if (url.pathname === '/v1/forecast') return answer();
  const name = url.searchParams.get('name')!;
  const id = Number(name.replace(/\D/g, ''));
  const place = { id, name, feature_code: 'PPL', latitude: id / 10, longitude: id / 10 };
  return Response.json({ results: [place] });
});

async function start() {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(module.createNestApplication<INestApplication<App>>());
  await app.init();
}
const api = () => request(app.getHttpServer());
const featured = () => app.get(LocationsService);
const addTown = async (id: number) => (await featured().add(`Town ${id}`)).added;
const weatherAt = (latitude: number, longitude = latitude) =>
  api().get('/api/weather').query({ latitude, longitude });

beforeEach(async () => {
  Logger.overrideLogger(false);
  folder = mkdtempSync(join(tmpdir(), 'weather-'));
  vi.useFakeTimers({ toFake: ['Date'] });
  at(0);
  vi.stubEnv('WEATHER_DB', join(folder, 'test.db'));
  vi.stubGlobal('fetch', upstream.mockClear());
  answer = () => Response.json(FORECAST);
  await start();
});

afterEach(async () => {
  await app.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true });
});

describe('the command for featured cities', () => {
  const run = (...args: string[]) => featuredCommand(featured(), args);

  test('adds, lists and removes', async () => {
    expect(await run('list')).toBe('No featured cities.');
    expect(await run('add', ' Town 1 ')).toBe('Added Town 1.');
    await run('add', 'Town 2', '2');
    expect(await run('list')).toBe('1  Town 1\n2  Town 2');
    expect(await run('remove', 'town 1')).toBe('Removed Town 1.');
    expect(await run('remove', '2')).toBe('Removed Town 2.');
    expect(await run('list')).toBe('No featured cities.');
  });

  test('explains what is wrong', async () => {
    await expect(run()).rejects.toThrow('npm run featured');
    await expect(run('add', ' ')).rejects.toThrow('npm run featured');
    await expect(run('add', 'New', 'York')).rejects.toThrow('quotes');
    await expect(run('remove', 'Town 1')).rejects.toThrow('isn’t a featured city');
  });

  test('stops at 20 cities', async () => {
    for (let id = 1; id <= 20; id++) await addTown(id);
    await expect(run('add', 'Town 21')).rejects.toThrow('full at 20');
  });
});

describe('weather for a visitor’s own cities', () => {
  test('needs valid coordinates', async () => {
    await weatherAt(41.85, -87.65).expect(200);
    await weatherAt(91, 0).expect(400);
    await api().get('/api/weather').query({ latitude: 'x', longitude: 1 }).expect(400);
    await api().get('/api/weather').query({ latitude: 1 }).expect(400);
  });

  test('shares one copy between nearly equal coordinates', async () => {
    await weatherAt(10.001).expect(200);
    await weatherAt(10.004).expect(200);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});

describe('limits per visitor', () => {
  test('stop one address and not the next', async () => {
    await app.close();
    vi.stubEnv('ORIGIN_SECRET', 'from-the-proxy');
    vi.stubEnv('VISITOR_IP_HEADER', 'X-Visitor-Ip');
    await start();
    const search = (ip: string) =>
      api()
        .get('/api/cities')
        .query({ q: 'Town 1' })
        .set({ 'x-origin-secret': 'from-the-proxy', 'x-visitor-ip': ip });
    for (let i = 0; i < 40; i++) await search('203.0.113.1').expect(200);
    const { body } = await search('203.0.113.1').expect(429);
    expect(body.message).toContain('Too many requests');
    await search('203.0.113.2').expect(200);
    // An IPv6 visitor has a whole /64 to pick addresses from, so it counts as one.
    for (let i = 0; i < 40; i++) await search(`2001:db8::${i.toString(16)}`).expect(200);
    await search('2001:db8::ffff').expect(429);
    await search('2001:db8:0:1::1').expect(200);
  });

  test('leave most new forecasts to other visitors', async () => {
    await app.close();
    vi.stubEnv('ORIGIN_SECRET', 'from-the-proxy');
    vi.stubEnv('VISITOR_IP_HEADER', 'X-Visitor-Ip');
    await start();
    await addTown(1);
    const visit = (ip: string, id: number) =>
      weatherAt(id / 10).set({ 'x-origin-secret': 'from-the-proxy', 'x-visitor-ip': ip });

    // A full list of 20 cities loads at once.
    const list = await Promise.all(Array.from({ length: 20 }, (_, n) => visit('203.0.113.1', n + 10)));
    expect(list.map(({ status }) => status)).toEqual(Array(20).fill(200));
    for (let id = 30; id < 40; id++) await visit('203.0.113.1', id).expect(200);
    const { body } = await visit('203.0.113.1', 40).expect(429);
    expect(body.message).toContain('Too many requests');

    // Saved copies and featured cities don't count, and nobody else is held up.
    await visit('203.0.113.1', 10).expect(200);
    await visit('203.0.113.1', 1).expect(200);
    await visit('203.0.113.2', 40).expect(200);
    at(1.1);
    await visit('203.0.113.1', 41).expect(200);
  });

  test('allow 200 searches a day, and say how long to wait', async () => {
    const search = () => api().get('/api/cities').query({ q: 'Town 1' });
    for (let i = 0; i < 200; i++) {
      at(Math.floor(i / 10));
      await search().expect(200);
    }
    const hour = await search().expect(429);
    expect(hour.body.message).toBe('Too many requests. Try again in 1 hour.');
    at(120);
    const day = await search().expect(429);
    expect(day.body.message).toBe('Too many requests. Try again in 22 hours.');
    // Searches free up again a day after they were made, without a further wait.
    at(24 * 60 + 1);
    await search().expect(200);
  });

  test('allow 300 new forecasts a day', async () => {
    for (let i = 0; i < 300; i++) {
      at(Math.floor(i / 10) * 5);
      await weatherAt(i / 10).expect(200);
    }
    at(300);
    const { body } = await weatherAt(50).expect(429);
    expect(body.message).toBe('Too many requests. Try again in 19 hours.');
  });

  test('ignore an address the visitor made up', async () => {
    const search = (ip: string) =>
      api().get('/api/cities').query({ q: 'Town 1' }).set({ 'x-forwarded-for': ip });
    for (let i = 0; i < 40; i++) await search(`203.0.113.${i}`).expect(200);
    await search('203.0.113.99').expect(429);
  });
});

test('refuses requests that skip the proxy', async () => {
  await app.close();
  vi.stubEnv('ORIGIN_SECRET', 'from-the-proxy');
  await start();
  await api().get('/api/locations').expect(403);
  await api().get('/api/locations').set('x-origin-secret', 'guess').expect(403);
  await api().get('/health').expect(200, { status: 'ok' });
  await api().get('/api/locations').set('x-origin-secret', 'from-the-proxy').expect(200);
});

test('refuses unsafe settings', () => {
  expect(() => readAccessSettings({ VISITOR_IP_HEADER: 'x-real-ip' })).toThrow('ORIGIN_SECRET');
  expect(readAccessSettings({})).toEqual({});
});

describe('the budget for Open-Meteo calls', () => {
  const spend = (purpose: Purpose, times: number) => {
    const budget = app.get(CallBudget);
    let allowed = 0;
    for (; allowed < times; allowed++) {
      try {
        budget.spend(purpose);
      } catch (error) {
        expect(error).toBeInstanceOf(BusyException);
        break;
      }
    }
    return allowed;
  };
  /** Fills in calls made earlier, which is faster than making them. */
  const earlier = (purpose: Purpose, minutesAgo: number, calls: number) =>
    app
      .get(Database)
      .prepare('INSERT INTO open_meteo_calls VALUES (?, ?, ?)')
      .run(START / MINUTE - minutesAgo, purpose, calls);

  test('limits each minute, and keeps room for the featured cities', () => {
    expect(spend('search', 1000)).toBe(180);
    expect(spend('visitor', 1000)).toBe(180);
    expect(spend('featured', 1000)).toBe(120);
    at(1);
    // The minute before still counts, so a burst can't straddle two minutes.
    expect(spend('search', 1000)).toBe(0);
    at(2);
    expect(spend('search', 1000)).toBe(180);
  });

  test('counts what a forecast really costs', async () => {
    await weatherAt(1).expect(200);
    const { calls } = app.get(Database).prepare('SELECT calls FROM open_meteo_calls').get()!;
    expect(calls).toBeCloseTo(1.2);
  });

  test('limits each hour', () => {
    earlier('visitor', 30, 1_490);
    expect(spend('visitor', 1000)).toBe(10);
    earlier('featured', 30, 2_495);
    expect(spend('featured', 1000)).toBe(5);
  });

  test('limits each day, also after a restart', async () => {
    earlier('search', 600, 2_799);
    expect(spend('search', 1000)).toBe(1);
    await app.close();
    await start();
    expect(spend('search', 1000)).toBe(0);
    earlier('featured', 600, 5_190);
    expect(spend('featured', 1000)).toBe(10);
    at(24 * 60);
    expect(spend('search', 1000)).toBe(180);
  });

  test('answers 503 when it is spent, or an older copy when there is one', async () => {
    const { latitude } = await addTown(1);
    await weatherAt(latitude).expect(200);
    await weatherAt(50).expect(200);
    at(20);
    earlier('featured', 5, 7_990);
    const { body } = await weatherAt(50).expect(200);
    expect(body.stale).toBe(true);
    expect((await weatherAt(60).expect(503)).body.message).toContain('busy');
    await api().get('/api/cities').query({ q: 'Town 9' }).expect(503);
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  test('visitors asking for a featured city don’t use the visitors’ share', async () => {
    await addTown(100);
    earlier('visitor', 5, 1_500);
    await weatherAt(20).expect(503);
    await weatherAt(10).expect(200);
  });
});

describe('when Open-Meteo refuses or fails', () => {
  test('pauses after a refusal, for longer each time', async () => {
    answer = () => new Response('', { status: 429 });
    await weatherAt(1).expect(502);
    await weatherAt(2).expect(503);
    expect(upstream).toHaveBeenCalledTimes(1);
    at(1);
    await weatherAt(3).expect(502);
    at(2);
    await weatherAt(4).expect(503);
    at(3);
    answer = () => Response.json(FORECAST);
    await weatherAt(5).expect(200);
  });

  test('waits as long as it is told to', async () => {
    answer = () => new Response('', { status: 429, headers: { 'Retry-After': '600' } });
    await weatherAt(1).expect(502);
    at(9);
    await weatherAt(2).expect(503);
  });

  test('pauses after five outages in a row, but not for bad requests', async () => {
    answer = () => new Response('', { status: 400 });
    for (let i = 0; i < 10; i++) await weatherAt(i).expect(502);
    answer = () => new Response('', { status: 503 });
    for (let i = 20; i < 25; i++) await weatherAt(i).expect(502);
    await weatherAt(30).expect(503);
    at(0.5);
    answer = () => Response.json(FORECAST);
    await weatherAt(31).expect(200);
  });
});

describe('the gate', () => {
  test('runs 8 calls for visitors, keeps 40 waiting and turns the rest away', async () => {
    const gate = new Gate(true);
    let running = 0;
    let most = 0;
    let open!: () => void;
    const opened = new Promise<void>((resolve) => (open = resolve));
    const call = async () => {
      most = Math.max(most, ++running);
      await opened;
      running--;
    };
    const calls = Array.from({ length: 60 }, () => gate.run(call));
    const settled = Promise.allSettled(calls);
    open();
    const results = await settled;
    expect(most).toBe(8);
    expect(results.filter(({ status }) => status === 'rejected')).toHaveLength(12);
    await expect(gate.run(async () => 'free again')).resolves.toBe('free again');
  });

  test('keeps places for featured cities, and lets them go first', async () => {
    const gate = new Gate(true);
    const order: string[] = [];
    const open: (() => void)[] = [];
    const call = (name: string) => () => {
      order.push(name);
      return new Promise<void>((resolve) => open.push(resolve));
    };
    const visitors = Array.from({ length: 48 }, () => gate.run(call('visitor')));
    await expect(gate.run(call('visitor'))).rejects.toThrow(BusyException);
    const featured = Array.from({ length: 4 }, () => gate.run(call('featured'), true));
    await vi.waitFor(() => expect(order).toHaveLength(10));
    expect(order.slice(8)).toEqual(['featured', 'featured']);

    // Two visitors' calls finish, and the waiting featured ones take their places.
    open.splice(0, 2).forEach((finish) => finish());
    await vi.waitFor(() => expect(order).toHaveLength(12));
    expect(order.slice(10)).toEqual(['featured', 'featured']);

    const all = Promise.all([...visitors, ...featured]);
    while (order.length < 52 || open.length) {
      open.splice(0).forEach((finish) => finish());
      await new Promise((resolve) => setImmediate(resolve));
    }
    await all;
  });

  test('turns a call away after 5 seconds in line', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const gate = new Gate(true);
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const running = Array.from({ length: 8 }, () => gate.run(() => finished));
    const late = vi.fn(async () => {});
    const waiting = expect(gate.run(late)).rejects.toThrow(BusyException);
    await vi.advanceTimersByTimeAsync(5_000);
    await waiting;
    finish();
    await Promise.all(running);
    expect(late).not.toHaveBeenCalled();
    await expect(gate.run(async () => 'free again')).resolves.toBe('free again');
  });

  test('drops waiting calls once it is paused', async () => {
    const gate = new Gate(true);
    const call = vi.fn(async () => {
      throw new RefusedError();
    });
    await Promise.allSettled(Array.from({ length: 30 }, () => gate.run(call)));
    expect(call).toHaveBeenCalledTimes(8);
    // Eight refusals at once count as one, so this is the first, short pause.
    at(1);
    await expect(gate.run(async () => 'back')).resolves.toBe('back');
    await expect(gate.run(async () => { throw new OutageError('down'); })).rejects.toThrow('down');
  });
});
