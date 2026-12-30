import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Coordinates, OpenMeteoService, round } from '../open-meteo/open-meteo.service.js';
import { readSettings } from '../open-meteo/settings.js';
import { Weather } from '../open-meteo/weather.js';
import { AddLocationDto } from './add-location.dto.js';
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

  async add({ query, placeId }: AddLocationDto): Promise<Location> {
    this.checkRoom();
    const matches = await this.openMeteo.search(query);
    const place =
      placeId === undefined
        ? matches[0]
        : matches.find((match) => match.placeId === placeId);
    if (!place) {
      throw new NotFoundException(`No city matches “${query}”. Check the spelling.`);
    }

    // Checked again, because other cities may have been added during the search.
    this.checkRoom();
    const saved = this.locations.add(place);
    if (!saved) {
      const label = [place.name, place.region, place.country].filter(Boolean).join(', ');
      throw new ConflictException(`${label} is already on your list.`);
    }
    return saved;
  }

  remove(id: number): void {
    if (!this.locations.remove(id)) throw this.notSaved();
  }

  restore(id: number): Location {
    this.checkRoom();
    const restored = this.locations.restore(id);
    if (!restored) {
      throw new NotFoundException('That city can’t be brought back. Add it again.');
    }
    return restored;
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
    return new NotFoundException('That city isn’t on your list.');
  }
}
