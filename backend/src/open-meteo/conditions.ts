// WMO weather interpretation codes, as documented by Open-Meteo.
const DESCRIPTIONS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Light freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light showers',
  81: 'Showers',
  82: 'Violent showers',
  85: 'Light snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  97: 'Heavy thunderstorm',
  99: 'Thunderstorm with heavy hail',
};

export const isSnow = (code: number | null) =>
  code !== null && ((code >= 71 && code <= 77) || code === 85 || code === 86);

const LIGHTEST_RAIN = 51;
const UNLIKELY = 20;

/**
 * Open-Meteo's code for a day is its most severe moment, so a brief drizzle that will probably
 * not happen makes the whole day look wet. Such a day gets the code for its clouds instead.
 */
export function dayCode(code: number | null, chance: number | null, cloudCover: number | null) {
  if (code === null || code < LIGHTEST_RAIN) return code;
  if (chance === null || chance >= UNLIKELY || cloudCover === null) return code;
  if (cloudCover < 25) return 1;
  return cloudCover < 70 ? 2 : 3;
}

export const describe = (code: number | null) =>
  (code === null ? undefined : DESCRIPTIONS[code]) ?? 'Unknown conditions';
