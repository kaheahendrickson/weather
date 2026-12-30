import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { BusyException, CallBudget, Purpose } from './call-budget.js';
import { dayCode, describe, isSnow } from './conditions.js';
import { Gate, OutageError, RefusedError } from './gate.js';
import { Place } from './place.js';
import { readSettings } from './settings.js';
import { SharedCache } from './shared-cache.js';
import { Forecast, Weather } from './weather.js';

const MAX_MATCHES = 5;
// Open-Meteo also returns islands, parks and airports. Ask for more than are shown, so
// enough are left once those are dropped.
const SEARCH_COUNT = 50;
// GeoNames codes for cities, towns and villages: https://www.geonames.org/export/codes.html
// The other PPL codes are left out: city sections, and abandoned, destroyed or historical places.
const TOWN_CODES = new Set([
  'PPL',
  'PPLA',
  'PPLA2',
  'PPLA3',
  'PPLA4',
  'PPLA5',
  'PPLC',
  'PPLF',
  'PPLG',
  'PPLL',
  'PPLR',
  'PPLS',
  'STLMT',
]);
const FORECAST_DAYS = 5;
const CURRENT_FIELDS = [
  'temperature_2m',
  'apparent_temperature',
  'relative_humidity_2m',
  'wind_speed_10m',
  'weather_code',
  'is_day',
];
const DAILY_FIELDS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_probability_max',
  'cloud_cover_mean',
];
const HOURLY_FIELDS = ['precipitation_probability'];
// Open-Meteo counts more than 10 variables as more than one call: https://open-meteo.com/en/pricing
const FORECAST_COST = Math.max(
  1,
  (CURRENT_FIELDS.length + DAILY_FIELDS.length + HOURLY_FIELDS.length) / 10,
);
const TIMEOUT_MS = 5_000;

// About a kilometre, finer than most forecast models. Nearby coordinates share one copy.
export const round = (degrees: number) => Math.round(degrees * 100) / 100;

const cacheKey = ({ latitude, longitude }: Coordinates) => `${round(latitude)},${round(longitude)}`;

/** Lowercase, without accents or punctuation, so "St. Louis" and "são paulo" compare well. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Open-Meteo also matches old and foreign names, so "New York" finds Florence, Indiana. Keeps the
 * top match, which is how "NYC" finds New York, and otherwise only names with the searched words.
 * When no name has them, as for a postcode, everything is kept.
 */
function relevant(query: string, matches: GeocodingMatch[]): GeocodingMatch[] {
  // "Paris, France" is matched as "Paris".
  const words = plain(query.split(',')[0]!);
  const named = (match: GeocodingMatch) => ` ${plain(match.name)}`.includes(` ${words}`);
  if (!words || !matches.some(named)) return matches;
  return matches.filter((match, index) => index === 0 || named(match));
}

export type Coordinates = Pick<Place, 'latitude' | 'longitude'>;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

interface GeocodingMatch {
  id: number;
  name: string;
  feature_code?: string;
  population?: number;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

interface GeocodingResponse {
  // Left out entirely when nothing matches.
  results?: GeocodingMatch[];
}

interface ForecastResponse {
  utc_offset_seconds: number;
  current: {
    time: string;
    temperature_2m: number | null;
    apparent_temperature: number | null;
    relative_humidity_2m: number | null;
    wind_speed_10m: number | null;
    weather_code: number | null;
    is_day: number;
  };
  daily: {
    time: string[];
    weather_code: (number | null)[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
    precipitation_probability_max: (number | null)[];
    cloud_cover_mean: (number | null)[];
  };
  hourly: {
    time: string[];
    precipitation_probability: (number | null)[];
  };
}

/** What the cache keeps. The hours let an older copy still tell what is left of today. */
interface SavedForecast {
  forecast: Forecast;
  hours: ForecastResponse['hourly'];
}

/**
 * The highest chance of rain or snow from now to midnight in the city, or null when unknown.
 * The day's own maximum also counts the hours that have passed.
 */
function chanceLeftToday({ forecast, hours }: SavedForecast): number | null {
  const cityClock = (at: number) =>
    new Date(at + forecast.utcOffsetSeconds * 1000).toISOString().slice(0, 16);
  const now = cityClock(Date.now());
  const midnight = `${cityClock(Date.now() + 24 * HOUR).slice(0, 10)}T00:00`;
  // Each value is for the hour that ends at its time.
  const left = hours.precipitation_probability.filter(
    (chance, index) => chance !== null && hours.time[index]! > now && hours.time[index]! <= midnight,
  ) as number[];
  return left.length ? Math.max(...left) : null;
}

@Injectable()
export class OpenMeteoService {
  private readonly logger = new Logger(OpenMeteoService.name);
  private readonly settings = readSettings();
  private readonly gate = new Gate(this.settings.limits);

  // Current conditions come from 15-minutely data, so asking more often gains little.
  private readonly forecasts = this.cache<SavedForecast>('forecast', 15 * MINUTE, 3 * HOUR);
  private readonly searches = this.cache<Place[]>('search', 24 * HOUR, 24 * HOUR);

  constructor(private readonly budget: CallBudget) {}

  /** Cities, towns and villages, with those of known population first. */
  async search(name: string): Promise<Place[]> {
    const { value } = await this.searches.get(name.toLowerCase(), () =>
      this.fetchPlaces(name),
    );
    return value;
  }

  /** Whether this place's forecast has to come from Open-Meteo, rather than from a saved copy. */
  needsCall(place: Coordinates): boolean {
    return this.forecasts.needsLoad(cacheKey(place));
  }

  /** Everyone who saved the same city has the same coordinates, so they share one copy. */
  async forecast(place: Coordinates, purpose: Purpose): Promise<Weather> {
    const latitude = round(place.latitude);
    const longitude = round(place.longitude);
    const { value, fetchedAt, stale } = await this.forecasts.get(
      cacheKey(place),
      () => this.fetchForecast(latitude, longitude, purpose),
    );
    const [today, ...nextDays] = value.forecast.daily;
    return {
      ...value.forecast,
      daily: today
        ? [{ ...today, precipitationChance: chanceLeftToday(value) }, ...nextDays]
        : [],
      fetchedAt: new Date(fetchedAt).toISOString(),
      stale,
    };
  }

  /** Tests against the fake can shorten the cache, or turn it off with 0. */
  private cache<T>(name: string, freshMs: number, fallbackMs: number) {
    const { cacheMs = freshMs } = this.settings;
    return new SharedCache<T>({
      name,
      freshMs: cacheMs,
      fallbackMs: cacheMs === 0 ? 0 : fallbackMs,
      // Short, so that "Try again" soon works. The gate protects Open-Meteo in a longer outage.
      retryMs: Math.min(10 * SECOND, cacheMs),
      maxEntries: 1000,
    });
  }

  private fetchPlaces(name: string): Promise<Place[]> {
    return this.get(
      'search',
      this.settings.searchUrl,
      { name, count: SEARCH_COUNT },
      ({ results = [] }: GeocodingResponse) => {
        const towns = results.filter((match) => TOWN_CODES.has(match.feature_code ?? ''));
        // The sort is stable, so Open-Meteo's order is kept within each group.
        towns.sort((a, b) => Number(!a.population) - Number(!b.population));
        return relevant(name, towns).slice(0, MAX_MATCHES).map((match) => ({
          placeId: match.id,
          name: match.name,
          region: match.admin1 ?? null,
          country: match.country ?? null,
          latitude: match.latitude,
          longitude: match.longitude,
        }));
      },
    );
  }

  private fetchForecast(
    latitude: number,
    longitude: number,
    purpose: Purpose,
  ): Promise<SavedForecast> {
    return this.get(
      purpose,
      this.settings.forecastUrl,
      {
        latitude,
        longitude,
        current: CURRENT_FIELDS.join(),
        daily: DAILY_FIELDS.join(),
        hourly: HOURLY_FIELDS.join(),
        timezone: 'auto',
        forecast_days: FORECAST_DAYS,
      },
      ({ current, daily, hourly, utc_offset_seconds }: ForecastResponse) => ({
        hours: {
          time: hourly.time,
          precipitation_probability: hourly.precipitation_probability,
        },
        forecast: {
          utcOffsetSeconds: utc_offset_seconds,
          current: {
            time: current.time,
            temperature: current.temperature_2m,
            feelsLike: current.apparent_temperature,
            humidity: current.relative_humidity_2m,
            windSpeed: current.wind_speed_10m,
            weatherCode: current.weather_code,
            description: describe(current.weather_code),
            isDay: current.is_day === 1,
          },
          // Open-Meteo sends one array per field. Turn them into one object per day.
          daily: daily.time.map((date, day) => {
            const worstCode = daily.weather_code[day] ?? null;
            const precipitationChance = daily.precipitation_probability_max[day] ?? null;
            const cloudCover = daily.cloud_cover_mean[day] ?? null;
            const weatherCode = dayCode(worstCode, precipitationChance, cloudCover);
            return {
              date,
              weatherCode,
              description: describe(weatherCode),
              high: daily.temperature_2m_max[day] ?? null,
              low: daily.temperature_2m_min[day] ?? null,
              precipitationChance,
              precipitationKind: isSnow(worstCode) ? 'snow' : 'rain',
            };
          }),
        },
      }),
    );
  }

  /** Any failure, including a response `convert` can't read, becomes a 502 or 503. */
  private async get<Response, Result>(
    purpose: Purpose,
    url: string,
    params: Record<string, string | number>,
    convert: (body: Response) => Result,
  ): Promise<Result> {
    const query = new URLSearchParams(
      Object.entries(params).map(([key, value]) => [key, String(value)]),
    );
    try {
      return await this.gate.run(async () => {
        this.budget.spend(purpose, purpose === 'search' ? 1 : FORECAST_COST);
        return this.call(`${url}?${query}`, convert);
      }, purpose === 'featured');
    } catch (error) {
      if (error instanceof BusyException) throw error;
      this.logger.warn(`Request to ${url} failed: ${error}`);
      throw new BadGatewayException(
        'The weather service isn’t responding. Try again in a minute.',
      );
    }
  }

  private async call<Response, Result>(
    url: string,
    convert: (body: Response) => Result,
  ): Promise<Result> {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 429) {
        const seconds = Number(response.headers.get('retry-after'));
        throw new RefusedError(seconds > 0 ? seconds * 1000 : 0);
      }
      // Other 4xx are about this one request, so they don't count as an outage.
      if (response.status >= 400 && response.status < 500) {
        throw new BadRequestError(`HTTP ${response.status}`);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return convert((await response.json()) as Response);
    } catch (error) {
      if (error instanceof RefusedError || error instanceof BadRequestError) throw error;
      throw new OutageError(String(error));
    }
  }
}

class BadRequestError extends Error {}
