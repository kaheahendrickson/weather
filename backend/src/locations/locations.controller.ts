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
  UseGuards,
} from '@nestjs/common';
import { OwnerGuard } from '../access/owner.guard.js';
import { OWNER_LIMIT } from '../access/visitor-limits.js';
import { Weather } from '../open-meteo/weather.js';
import { AddLocationDto } from './add-location.dto.js';
import { Location } from './location.js';
import { LocationsService } from './locations.service.js';

/** The featured cities. Everyone sees them, and only the owner changes them. */
@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  list(): Location[] {
    return this.locations.list();
  }

  @Post()
  @OWNER_LIMIT
  @UseGuards(OwnerGuard)
  add(@Body() body: AddLocationDto): Promise<Location> {
    return this.locations.add(body);
  }

  @Delete(':id')
  @OWNER_LIMIT
  @UseGuards(OwnerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): void {
    this.locations.remove(id);
  }

  /** Undoes the latest removal. */
  @Post(':id/restore')
  @OWNER_LIMIT
  @UseGuards(OwnerGuard)
  @HttpCode(HttpStatus.OK)
  restore(@Param('id', ParseIntPipe) id: number): Location {
    return this.locations.restore(id);
  }

  @Get(':id/weather')
  weather(@Param('id', ParseIntPipe) id: number): Promise<Weather> {
    return this.locations.weather(id);
  }
}
