import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { OwnerController } from './access/owner.controller.js';
import { VisitorLimitsModule } from './access/visitor-limits.js';
import { CitiesModule } from './cities/cities.module.js';
import { DatabaseModule } from './database.js';
import { LocationsModule } from './locations/locations.module.js';

@Module({
  imports: [DatabaseModule, VisitorLimitsModule, CitiesModule, LocationsModule],
  controllers: [OwnerController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
