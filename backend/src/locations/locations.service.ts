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
    if (!this.locations.remove(id)) throw new NotFoundException('That city isn’t featured.');
  }

  /** The weather of any place: a featured city, or one that a visitor keeps in their browser. */
  weather(place: Coordinates): Promise<Weather> {
    // Visitors can't use up the calls set aside for the featured cities by asking for the same ones.
    return this.openMeteo.forecast(place, this.isFeatured(place) ? 'featured' : 'visitor');
  }

  /** Whether this uses one of the calls to Open-Meteo that all visitors share. */
  usesVisitorCall(place: Coordinates): boolean {
    return this.openMeteo.needsCall(place) && !this.isFeatured(place);
  }

  private isFeatured(place: Coordinates): boolean {
    return this.locations
      .findAll()
      .some(
        ({ latitude, longitude }) =>
          round(latitude) === round(place.latitude) &&
          round(longitude) === round(place.longitude),
      );
  }

  private checkRoom() {
    if (this.limits && this.locations.findAll().length >= MAX_CITIES) {
      throw new ConflictException(`The list is full at ${MAX_CITIES} cities. Remove one first.`);
    }
  }
}
