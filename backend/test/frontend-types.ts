// Not a test to run: `npx tsc --noEmit` fails here when the API and the page's types differ.
import type * as page from '../../frontend/src/api.js';
import type { Location } from '../src/locations/location.js';
import type { Place } from '../src/open-meteo/place.js';
import type { Weather } from '../src/open-meteo/weather.js';

/** The page marks new fields optional to cope with an older backend. This backend sends them all. */
type Complete<T> = T extends object ? { [K in keyof T]-?: Complete<T[K]> } : T;

type Fits<Sent extends Expected, Expected> = Sent;

export type Checks = [
  Fits<Weather, Complete<page.Weather>>,
  Fits<Place, Complete<page.Place>>,
  Fits<Location, Complete<page.FeaturedCity>>,
];
