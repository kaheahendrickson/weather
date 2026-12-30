import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { VisitorLimitsModule } from './access/visitor-limits.module.js';
import { CitiesModule } from './cities/cities.module.js';
import { DatabaseModule } from './database.js';
import { LocationsModule } from './locations/locations.module.js';

@Module({
  imports: [DatabaseModule, VisitorLimitsModule, CitiesModule, LocationsModule],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
