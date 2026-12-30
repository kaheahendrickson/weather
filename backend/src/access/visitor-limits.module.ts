import { ExecutionContext } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { Request } from 'express';
import { LocationsModule } from '../locations/locations.module.js';
import { LocationsService } from '../locations/locations.service.js';
import { readSettings } from '../open-meteo/settings.js';
import { DAY, HOUR, MINUTE } from './visitor-limits.js';

// Limits per visitor address. Each route is counted on its own, in memory.
export const VisitorLimitsModule = ThrottlerModule.forRootAsync({
  imports: [LocationsModule],
  inject: [LocationsService],
  useFactory: (locations: LocationsService) => {
    const { limits } = readSettings();
    /** True for requests that don't use up one of the forecasts all visitors share. */
    const isFree = (context: ExecutionContext) => {
      const { query } = context.switchToHttp().getRequest<Request>();
      const place = { latitude: Number(query.latitude), longitude: Number(query.longitude) };
      if (Number.isNaN(place.latitude) || Number.isNaN(place.longitude)) return true;
      return !locations.usesVisitorCall(place);
    };
    // Without a block, a place frees up as soon as the oldest forecast is long enough ago.
    const newForecasts = { blockDuration: 0, skipIf: (context: ExecutionContext) => !limits || isFree(context) };
    return {
      throttlers: [
        { name: 'minute', ttl: MINUTE, limit: 120 },
        { name: 'hour', ttl: HOUR, limit: 2_000 },
        { name: 'day', ttl: DAY, limit: 10_000 },
        // All visitors share about 163 new forecasts a minute, so nobody may take most of them.
        // A full list of 20 cities still loads at once, and can refresh every 15 minutes.
        { name: 'new-minute', ttl: MINUTE, limit: 30, ...newForecasts },
        { name: 'new-hour', ttl: HOUR, limit: 240, ...newForecasts },
        { name: 'new-day', ttl: DAY, limit: 800, ...newForecasts },
      ],
      skipIf: () => !limits,
      errorMessage: 'Too many requests. Wait a few minutes, then try again.',
    };
  },
});
