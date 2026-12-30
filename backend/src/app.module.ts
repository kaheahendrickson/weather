import { Module } from '@nestjs/common';
import { CitiesModule } from './cities/cities.module.js';
import { LocationsModule } from './locations/locations.module.js';

@Module({ imports: [CitiesModule, LocationsModule] })
export class AppModule {}
