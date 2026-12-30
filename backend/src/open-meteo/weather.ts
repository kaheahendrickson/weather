export class CurrentWeather {
  /** Local to the city, without an offset. */
  time: string;
  temperature: number | null;
  feelsLike: number | null;
  humidity: number | null;
  windSpeed: number | null;
  weatherCode: number | null;
  description: string;
  isDay: boolean;
}

export class DailyForecast {
  date: string;
  weatherCode: number | null;
  description: string;
  high: number | null;
  low: number | null;
  precipitationChance: number | null;
}

/** Metric units. The first day of `daily` is today. */
export class Forecast {
  current: CurrentWeather;
  daily: DailyForecast[];
}

export class Weather extends Forecast {
  /** When this copy was fetched from Open-Meteo. */
  fetchedAt: string;
  /** True when it is due for a refresh but Open-Meteo didn't answer. */
  stale: boolean;
}
