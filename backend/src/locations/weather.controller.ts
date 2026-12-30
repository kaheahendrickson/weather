import { Controller, Get, Query } from '@nestjs/common';
import { ANY_PLACE_LIMIT } from '../access/visitor-limits.js';
import { Weather } from '../open-meteo/weather.js';
import { LocationsService } from './locations.service.js';
import { WeatherQuery } from './weather.query.js';

@Controller('weather')
export class WeatherController {
  constructor(private readonly locations: LocationsService) {}

  /** The weather of a featured city or of a visitor's own. */
  @Get()
  @ANY_PLACE_LIMIT
  weather(@Query() place: WeatherQuery): Promise<Weather> {
    return this.locations.weather(place);
  }
}
