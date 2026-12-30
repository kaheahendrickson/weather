// Made-up search data in the shape Open-Meteo returns. Ids are ours, not GeoNames'.
const PLACES = [
  // name, feature code, population, region, country, code, latitude, longitude, timezone
  ['Chicago', 'PPLA2', 2664452, 'Illinois', 'United States', 'US', 41.85, -87.65, 'America/Chicago'],
  ['Chicago Heights', 'PPL', 30276, 'Illinois', 'United States', 'US', 41.51, -87.64, 'America/Chicago'],
  ['Chicago Midway Airport', 'AIRP', undefined, 'Illinois', 'United States', 'US', 41.79, -87.75, 'America/Chicago'],
  ['Springfield', 'PPLA2', 170188, 'Missouri', 'United States', 'US', 37.22, -93.3, 'America/Chicago'],
  ['Springfield', 'PPLA', 114394, 'Illinois', 'United States', 'US', 39.8, -89.64, 'America/Chicago'],
  ['Springfield', 'PPL', 155929, 'Massachusetts', 'United States', 'US', 42.1, -72.59, 'America/New_York'],
  ['Springfield', 'PPL', undefined, 'Otago', 'New Zealand', 'NZ', -43.34, 171.93, 'Pacific/Auckland'],
  ['New York', 'PPL', 8804190, 'New York', 'United States', 'US', 40.71, -74.01, 'America/New_York'],
  ['Los Angeles', 'PPLA2', 3898747, 'California', 'United States', 'US', 34.05, -118.24, 'America/Los_Angeles'],
  ['Honolulu', 'PPLA', 350964, 'Hawaii', 'United States', 'US', 21.31, -157.86, 'Pacific/Honolulu'],
  ['Honolulu Zoo', 'PRK', undefined, 'Hawaii', 'United States', 'US', 21.27, -157.82, 'Pacific/Honolulu'],
  ['Hilo', 'PPLA2', 44186, 'Hawaii', 'United States', 'US', 19.73, -155.09, 'Pacific/Honolulu'],
  ['Anchorage', 'PPLA2', 291247, 'Alaska', 'United States', 'US', 61.22, -149.9, 'America/Anchorage'],
  ['Toronto', 'PPLA', 2794356, 'Ontario', 'Canada', 'CA', 43.7, -79.42, 'America/Toronto'],
  ['Mexico City', 'PPLC', 9209944, 'Mexico City', 'Mexico', 'MX', 19.43, -99.13, 'America/Mexico_City'],
  ['São Paulo', 'PPLA', 11451245, 'São Paulo', 'Brazil', 'BR', -23.55, -46.64, 'America/Sao_Paulo'],
  ['London', 'PPLC', 8961989, 'England', 'United Kingdom', 'GB', 51.51, -0.13, 'Europe/London'],
  ['Paris', 'PPLC', 2138551, 'Île-de-France', 'France', 'FR', 48.85, 2.35, 'Europe/Paris'],
  ['Berlin', 'PPLC', 3426354, 'Berlin', 'Germany', 'DE', 52.52, 13.41, 'Europe/Berlin'],
  ['Cairo', 'PPLC', 9606916, 'Cairo', 'Egypt', 'EG', 30.06, 31.25, 'Africa/Cairo'],
  ['Nairobi', 'PPLC', 4397073, 'Nairobi', 'Kenya', 'KE', -1.28, 36.82, 'Africa/Nairobi'],
  ['Mumbai', 'PPLA', 12691836, 'Maharashtra', 'India', 'IN', 19.07, 72.88, 'Asia/Kolkata'],
  ['Singapore', 'PPLC', 5638700, undefined, 'Singapore', 'SG', 1.29, 103.85, 'Asia/Singapore'],
  ['Tokyo', 'PPLC', 9733276, 'Tokyo', 'Japan', 'JP', 35.69, 139.69, 'Asia/Tokyo'],
  ['Sydney', 'PPLA', 4627345, 'New South Wales', 'Australia', 'AU', -33.87, 151.21, 'Australia/Sydney'],
].map(([name, feature_code, population, admin1, country, country_code, latitude, longitude, timezone], index) => ({
  id: 900_000_001 + index,
  name,
  latitude,
  longitude,
  feature_code,
  country_code,
  timezone,
  population,
  country,
  admin1,
}));

export const TEST_CITIES = 10_000;

/** "Testville 1" to "Testville 10000": as many separate cities as a load test needs. */
const testville = (number) => ({
  id: 910_000_000 + number,
  name: `Testville ${number}`,
  // A grid, so no two share coordinates and with them a cached forecast.
  latitude: -49.5 + Math.floor((number - 1) / 100),
  longitude: -148.5 + 3 * ((number - 1) % 100),
  feature_code: 'PPL',
  country_code: 'XX',
  timezone: 'GMT',
  population: 1000 + number,
  country: 'Testland',
  admin1: 'Simulation',
});

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Places whose name starts with the search, in any letter case and without accents. */
export function search(name, count) {
  const wanted = plain(name);
  if (wanted.length < 2) return [];
  const number = Number(/^testville ([1-9]\d*)$/.exec(wanted)?.[1]);
  if (number <= TEST_CITIES) return [testville(number)];
  if ('testville'.startsWith(wanted)) {
    return Array.from({ length: count }, (_, index) => testville(index + 1));
  }
  return PLACES.filter((place) => plain(place.name).startsWith(wanted)).slice(0, count);
}

export const timezoneAt = (latitude, longitude) =>
  PLACES.find((place) => place.latitude === latitude && place.longitude === longitude)?.timezone ??
  'GMT';
