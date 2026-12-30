export interface OpenMeteoSettings {
  searchUrl: string;
  forecastUrl: string;
  /** How long answers are reused, or undefined for the normal times. 0 turns the cache off. */
  cacheMs?: number;
  /** False only in load tests against the fake. */
  limits: boolean;
}

/** The real service, unless `OPEN_METEO_URL` points at the fake one. */
export function readSettings(env = process.env): OpenMeteoSettings {
  const base = env.OPEN_METEO_URL?.replace(/\/+$/, '');
  const cacheSeconds = env.WEATHER_CACHE_SECONDS;
  if (!base) {
    if (env.LIMITS === 'off') {
      throw new Error('LIMITS=off is for tests against the fake. Set OPEN_METEO_URL too.');
    }
    if (cacheSeconds) {
      throw new Error(
        'WEATHER_CACHE_SECONDS is for tests against the fake. Set OPEN_METEO_URL too, so the real Open-Meteo isn’t flooded.',
      );
    }
    return {
      searchUrl: 'https://geocoding-api.open-meteo.com/v1/search',
      forecastUrl: 'https://api.open-meteo.com/v1/forecast',
      limits: true,
    };
  }

  const { hostname } = new URL(base);
  if (/(^|\.)open-meteo\.com\.?$/.test(hostname)) {
    throw new Error('OPEN_METEO_URL is for the fake. Leave it out to use the real Open-Meteo.');
  }
  const seconds = cacheSeconds ? Number(cacheSeconds) : undefined;
  if (seconds !== undefined && !(seconds >= 0)) {
    throw new Error('WEATHER_CACHE_SECONDS must be 0 or more.');
  }
  return {
    searchUrl: `${base}/v1/search`,
    forecastUrl: `${base}/v1/forecast`,
    cacheMs: seconds === undefined ? undefined : seconds * 1000,
    limits: env.LIMITS !== 'off',
  };
}
