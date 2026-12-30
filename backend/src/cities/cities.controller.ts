import { Controller, Get, Query } from '@nestjs/common';
import { OpenMeteoService } from '../open-meteo/open-meteo.service.js';
import { Place } from '../open-meteo/place.js';
import { SearchCitiesQuery } from './search-cities.query.js';

@Controller('cities')
export class CitiesController {
  constructor(private readonly openMeteo: OpenMeteoService) {}

  /** Cities matching a name, for the search suggestions. */
  @Get()
  async search(@Query() { q }: SearchCitiesQuery): Promise<Place[]> {
    return q ? this.openMeteo.search(q) : [];
  }
}
