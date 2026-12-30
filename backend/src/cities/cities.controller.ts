import { Controller, Get, Query } from '@nestjs/common';
import { SEARCH_LIMIT } from '../access/visitor-limits.js';
import { OpenMeteoService } from '../open-meteo/open-meteo.service.js';
import { Place } from '../open-meteo/place.js';
import { SearchCitiesQuery } from './search-cities.query.js';

@Controller('cities')
export class CitiesController {
  constructor(private readonly openMeteo: OpenMeteoService) {}

  /** Cities matching a name, for the search suggestions. */
  @Get()
  @SEARCH_LIMIT
  async search(@Query() { q }: SearchCitiesQuery): Promise<Place[]> {
    return q ? this.openMeteo.search(q) : [];
  }
}
