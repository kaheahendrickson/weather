// Changes the featured cities from the command line. A running backend shows them at once.
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { featuredCommand } from './locations/featured-command.js';
import { LocationsService } from './locations/locations.service.js';

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
try {
  console.log(await featuredCommand(app.get(LocationsService), process.argv.slice(2)));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await app.close();
}
