import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { OpenMeteoService } from '../open-meteo/open-meteo.service.js';
import { Weather } from '../open-meteo/weather.js';
import { AddLocationDto } from './add-location.dto.js';
import { Location } from './location.js';
import { LocationsRepository } from './locations.repository.js';

@Injectable()
export class LocationsService {
  constructor(
    private readonly locations: LocationsRepository,
    private readonly openMeteo: OpenMeteoService,
  ) {}

  list(): Location[] {
    return this.locations.findAll();
  }

  async add({ query, placeId }: AddLocationDto): Promise<Location> {
    const matches = await this.openMeteo.search(query);
    const place =
      placeId === undefined
        ? matches[0]
        : matches.find((match) => match.placeId === placeId);
    if (!place) {
      throw new NotFoundException(`No city matches “${query}”. Check the spelling.`);
    }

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
    const restored = this.locations.restore(id);
    if (!restored) {
      throw new NotFoundException('That city can’t be brought back. Add it again.');
    }
    return restored;
  }

  async weather(id: number): Promise<Weather> {
    const location = this.locations.findOne(id);
    if (!location) throw this.notSaved();
    return this.openMeteo.forecast(location.latitude, location.longitude);
  }

  private notSaved() {
    return new NotFoundException('That city isn’t on your list.');
  }
}
