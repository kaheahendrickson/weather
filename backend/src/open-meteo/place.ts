/** A geocoding match. `placeId` is Open-Meteo's own id for the place. */
export class Place {
  placeId: number;
  name: string;
  region: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
}
