import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { DatabaseSync } from 'node:sqlite';

/** The app's one SQLite connection. The path is relative to the backend folder. */
@Injectable()
export class Database extends DatabaseSync implements OnModuleDestroy {
  constructor() {
    super(process.env.WEATHER_DB ?? 'weather.db');
  }

  onModuleDestroy() {
    this.close();
  }
}

@Global()
@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {}
