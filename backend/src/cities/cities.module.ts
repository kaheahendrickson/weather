import { Module } from '@nestjs/common';
import { OpenMeteoModule } from '../open-meteo/open-meteo.module.js';
import { CitiesController } from './cities.controller.js';

@Module({ imports: [OpenMeteoModule], controllers: [CitiesController] })
export class CitiesModule {}
