import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { Weather } from '../open-meteo/weather.js';
import { AddLocationDto } from './add-location.dto.js';
import { Location } from './location.js';
import { LocationsService } from './locations.service.js';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  list(): Location[] {
    return this.locations.list();
  }

  @Post()
  add(@Body() body: AddLocationDto): Promise<Location> {
    return this.locations.add(body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): void {
    this.locations.remove(id);
  }

  /** Undoes the latest removal. */
  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(@Param('id', ParseIntPipe) id: number): Location {
    return this.locations.restore(id);
  }

  @Get(':id/weather')
  weather(@Param('id', ParseIntPipe) id: number): Promise<Weather> {
    return this.locations.weather(id);
  }
}
