// Made-up weather in the shape Open-Meteo returns. The same place and day always give the same
// values, so a test can be repeated.
import { createHash } from 'node:crypto';
import { timezoneAt } from './places.js';

const DAY = 86_400_000;
const DRY = [0, 1, 2, 3, 45];
const RAIN = [51, 61, 63, 65, 80, 95];
const SNOW = [71, 73, 75, 85];

const round = (value) => Math.round(value * 10) / 10;

/** A number from 0 up to 1 that depends only on the seed. */
const random = (...seed) =>
  createHash('sha256').update(seed.join()).digest().readUInt32BE() / 2 ** 32;

/** Date and time on the clock in that timezone, as "2026-01-05T09:15:00". */
const localTime = (at, timezone) =>
  new Date(at).toLocaleString('sv-SE', { timeZone: timezone }).replace(' ', 'T');

function dayAt(latitude, longitude, date) {
  const pick = (what) => random(latitude, longitude, date, what);
  const month = Number(date.slice(5, 7));
  const summer = Math.cos(((month - 7) / 6) * Math.PI) * Math.sign(latitude || 1);
  const mean = 28 - 0.45 * Math.abs(latitude) + (summer * Math.abs(latitude)) / 4 + 6 * pick('t') - 3;
  const high = round(mean + 2 + 4 * pick('high'));
  const low = round(mean - 2 - 4 * pick('low'));
  const wet = pick('wet') < 0.4;
  const codes = !wet ? DRY : high < 1 ? SNOW : RAIN;
  return {
    high,
    low,
    code: codes[Math.floor(pick('code') * codes.length)],
    cloud: Math.round(100 * pick('cloud')),
    peak: Math.floor(24 * pick('peak')),
    // Now and then a wet code with a small chance, which real forecasts have for a brief drizzle.
    chance: Math.round(wet && pick('brief') >= 0.25 ? 50 + 50 * pick('chance') : 30 * pick('chance')),
  };
}

const CURRENT = {
  temperature_2m: ['°C', ({ temperature }) => temperature],
  apparent_temperature: ['°C', ({ temperature, wind }) => round(temperature - wind / 10)],
  relative_humidity_2m: ['%', ({ chance }) => Math.round(40 + chance / 2)],
  wind_speed_10m: ['km/h', ({ wind }) => wind],
  weather_code: ['wmo code', ({ code }) => code],
  is_day: ['', ({ hour }) => Number(hour >= 6 && hour < 18)],
};
const DAILY = {
  weather_code: ['wmo code', ({ code }) => code],
  temperature_2m_max: ['°C', ({ high }) => high],
  temperature_2m_min: ['°C', ({ low }) => low],
  precipitation_probability_max: ['%', ({ chance }) => chance],
  cloud_cover_mean: ['%', ({ cloud }) => cloud],
};
const HOURLY = {
  // The day's full chance at one hour, and less at the others.
  precipitation_probability: ['%', ({ chance, peak }, hour, share) =>
    hour === peak ? chance : Math.round(chance * share)],
};

/** Fields the fake doesn't have, so a new one in the app fails loudly here. */
export const unknownFields = (current, daily, hourly) => [
  ...current.filter((field) => !Object.hasOwn(CURRENT, field)),
  ...daily.filter((field) => !Object.hasOwn(DAILY, field)),
  ...hourly.filter((field) => !Object.hasOwn(HOURLY, field)),
];

export function forecast({ latitude, longitude, current, daily, hourly, days, auto }, now = Date.now()) {
  const timezone = auto ? timezoneAt(latitude, longitude) : 'GMT';
  const time = localTime(now - (now % 900_000), timezone).slice(0, 16);
  const today = time.slice(0, 10);
  const dates = Array.from({ length: days }, (_, day) =>
    new Date(Date.parse(today) + day * DAY).toISOString().slice(0, 10),
  );

  const hour = Number(time.slice(11, 13)) + Number(time.slice(14, 16)) / 60;
  const weather = dayAt(latitude, longitude, today);
  // Warmest at 15:00, coldest at 3:00.
  const warmth = (1 + Math.cos(((hour - 15) / 12) * Math.PI)) / 2;
  const moment = {
    ...weather,
    hour,
    temperature: round(weather.low + (weather.high - weather.low) * warmth),
    wind: round(35 * random(latitude, longitude, time, 'wind')),
  };
  const week = dates.map((date) => dayAt(latitude, longitude, date));

  const hours = dates.flatMap((date, day) =>
    Array.from({ length: 24 }, (_, hour) => ({
      time: `${date}T${String(hour).padStart(2, '0')}:00`,
      read: (read) => read(week[day], hour, random(latitude, longitude, date, hour, 'share')),
    })),
  );

  const fields = (names, table, value) =>
    Object.fromEntries(names.map((name) => [name, value(table[name])]));
  const unit = ([text]) => text;
  return {
    latitude,
    longitude,
    generationtime_ms: 0.1,
    utc_offset_seconds:
      (Date.parse(`${localTime(now, timezone)}Z`) - Math.floor(now / 1000) * 1000) / 1000,
    timezone,
    timezone_abbreviation: timezone,
    elevation: 0,
    ...(current.length && {
      current_units: { time: 'iso8601', interval: 'seconds', ...fields(current, CURRENT, unit) },
      current: { time, interval: 900, ...fields(current, CURRENT, ([, read]) => read(moment)) },
    }),
    ...(daily.length && {
      daily_units: { time: 'iso8601', ...fields(daily, DAILY, unit) },
      daily: { time: dates, ...fields(daily, DAILY, ([, read]) => week.map(read)) },
    }),
    ...(hourly.length && {
      hourly_units: { time: 'iso8601', ...fields(hourly, HOURLY, unit) },
      hourly: {
        time: hours.map(({ time }) => time),
        ...fields(hourly, HOURLY, ([, read]) => hours.map((hour) => hour.read(read))),
      },
    }),
  };
}
