import { Module } from '@nestjs/common';
import { CallBudget } from './call-budget.js';
import { OpenMeteoService } from './open-meteo.service.js';

@Module({ providers: [OpenMeteoService, CallBudget], exports: [OpenMeteoService] })
export class OpenMeteoModule {}
