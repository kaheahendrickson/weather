import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { Weather } from '../open-meteo/weather.js';
import { Location } from './location.js';
import { LocationsService } from './locations.service.js';

/** The featured cities. The API only reads them. `npm run featured` changes them. */
@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  list(): Location[] {
    return this.locations.list();
  }

  @Get(':id/weather')
  weather(@Param('id', ParseIntPipe) id: number): Promise<Weather> {
    return this.locations.weather(id);
  }
}
