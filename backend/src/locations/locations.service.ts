import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Coordinates, OpenMeteoService, round } from '../open-meteo/open-meteo.service.js';
import { readSettings } from '../open-meteo/settings.js';
import { Place } from '../open-meteo/place.js';
import { Weather } from '../open-meteo/weather.js';
import { Location } from './location.js';
import { LocationsRepository } from './locations.repository.js';

const MAX_CITIES = 20;

@Injectable()
export class LocationsService {
  private readonly limits = readSettings().limits;

  constructor(
    private readonly locations: LocationsRepository,
    private readonly openMeteo: OpenMeteoService,
  ) {}

  list(): Location[] {
    return this.locations.findAll();
  }

  /** Saves the best match, or the one with the given id. Also returns the other matches. */
  async add(name: string, placeId?: number): Promise<{ added: Location; others: Place[] }> {
    this.checkRoom();
    const matches = await this.openMeteo.search(name);
    const place =
      placeId === undefined
        ? matches[0]
        : matches.find((match) => match.placeId === placeId);
    if (!place) throw new NotFoundException(`No city matches “${name}”. Check the spelling.`);

    const added = this.locations.add(place);
    if (!added) {
      const label = [place.name, place.region, place.country].filter(Boolean).join(', ');
      throw new ConflictException(`${label} is already a featured city.`);
    }
    return { added, others: matches.filter((match) => match !== place) };
  }

  remove(id: number): void {
    if (!this.locations.remove(id)) throw this.notSaved();
  }

  async weather(id: number): Promise<Weather> {
    const location = this.locations.findOne(id);
    if (!location) throw this.notSaved();
    return this.openMeteo.forecast(location, 'featured');
  }

  /** The weather of any place, for cities that visitors keep in their own browser. */
  weatherAt(place: Coordinates): Promise<Weather> {
    // Visitors can't use up the calls set aside for the featured cities by asking for the same ones.
    const featured = this.locations
      .findAll()
      .some(
        ({ latitude, longitude }) =>
          round(latitude) === round(place.latitude) &&
          round(longitude) === round(place.longitude),
      );
    return this.openMeteo.forecast(place, featured ? 'featured' : 'visitor');
  }

  private checkRoom() {
    if (this.limits && this.locations.findAll().length >= MAX_CITIES) {
      throw new ConflictException(`The list is full at ${MAX_CITIES} cities. Remove one first.`);
    }
  }

  private notSaved() {
    return new NotFoundException('That city isn’t featured.');
  }
}
