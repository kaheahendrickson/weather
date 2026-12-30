import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { describe } from './conditions.js';
import { Place } from './place.js';
import { Weather } from './weather.js';

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const MAX_MATCHES = 5;
const FORECAST_DAYS = 5;
const TIMEOUT_MS = 10_000;

interface GeocodingResponse {
  // Left out entirely when nothing matches.
  results?: {
    id: number;
    name: string;
    admin1?: string;
    country?: string;
    latitude: number;
    longitude: number;
  }[];
}

interface ForecastResponse {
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
  };
}

@Injectable()
export class OpenMeteoService {
  private readonly logger = new Logger(OpenMeteoService.name);

  search(name: string): Promise<Place[]> {
    return this.get(
      GEOCODING_URL,
      { name, count: MAX_MATCHES },
      ({ results = [] }: GeocodingResponse) =>
        results.map((match) => ({
          placeId: match.id,
          name: match.name,
          region: match.admin1 ?? null,
          country: match.country ?? null,
          latitude: match.latitude,
          longitude: match.longitude,
        })),
    );
  }

  forecast(latitude: number, longitude: number): Promise<Weather> {
    return this.get(
      FORECAST_URL,
      {
        latitude,
        longitude,
        current:
          'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
        daily:
          'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
        timezone: 'auto',
        forecast_days: FORECAST_DAYS,
      },
      ({ current, daily }: ForecastResponse) => ({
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
          const weatherCode = daily.weather_code[day] ?? null;
          return {
            date,
            weatherCode,
            description: describe(weatherCode),
            high: daily.temperature_2m_max[day] ?? null,
            low: daily.temperature_2m_min[day] ?? null,
            precipitationChance: daily.precipitation_probability_max[day] ?? null,
          };
        }),
      }),
    );
  }

  /** Any failure, including a response `convert` can't read, becomes a 502. */
  private async get<Response, Result>(
    url: string,
    params: Record<string, string | number>,
    convert: (body: Response) => Result,
  ): Promise<Result> {
    const query = new URLSearchParams(
      Object.entries(params).map(([key, value]) => [key, String(value)]),
    );
    try {
      const response = await fetch(`${url}?${query}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return convert((await response.json()) as Response);
    } catch (error) {
      this.logger.warn(`Request to ${url} failed: ${error}`);
      throw new BadGatewayException(
        'The weather service isn’t responding. Try again in a minute.',
      );
    }
  }
}
