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
  /** What most of the day looks like. Rain or snow that is unlikely is left to the chance. */
  weatherCode: number | null;
  description: string;
  high: number | null;
  low: number | null;
  /** The highest of the day. For today, only of the hours still to come. */
  precipitationChance: number | null;
  precipitationKind: 'rain' | 'snow';
}

/** Metric units. The first day of `daily` is today. */
export class Forecast {
  /** To show the time in the city. */
  utcOffsetSeconds: number;
  current: CurrentWeather;
  daily: DailyForecast[];
}

export class Weather extends Forecast {
  /** When this copy was fetched from Open-Meteo. */
  fetchedAt: string;
  /** True when it is due for a refresh but Open-Meteo didn't answer. */
  stale: boolean;
}
