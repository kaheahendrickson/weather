import { Controller, Get } from '@nestjs/common';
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
}
