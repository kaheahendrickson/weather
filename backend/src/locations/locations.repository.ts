import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { DatabaseSync } from 'node:sqlite';
import { Place } from '../open-meteo/place.js';
import { Location } from './location.js';

const COLUMNS = 'id, place_id AS placeId, name, region, country, latitude, longitude';

/** Saved locations in SQLite. The path is relative to the backend folder. */
@Injectable()
export class LocationsRepository implements OnModuleDestroy {
  private readonly db = new DatabaseSync(process.env.WEATHER_DB ?? 'weather.db');

  constructor() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS locations (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        place_id  INTEGER NOT NULL UNIQUE,
        name      TEXT NOT NULL,
        region    TEXT,
        country   TEXT,
        latitude  REAL NOT NULL,
        longitude REAL NOT NULL
      )
    `);
  }

  onModuleDestroy() {
    this.db.close();
  }

  findAll(): Location[] {
    const rows = this.db.prepare(`SELECT ${COLUMNS} FROM locations ORDER BY id`).all();
    return rows as unknown as Location[];
  }

  findOne(id: number): Location | undefined {
    const row = this.db.prepare(`SELECT ${COLUMNS} FROM locations WHERE id = ?`).get(id);
    return row as unknown as Location | undefined;
  }

  /** Returns undefined when the place is already saved. */
  add(place: Place): Location | undefined {
    const row = this.db
      .prepare(
        `INSERT INTO locations (place_id, name, region, country, latitude, longitude)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (place_id) DO NOTHING
         RETURNING ${COLUMNS}`,
      )
      .get(
        place.placeId,
        place.name,
        place.region,
        place.country,
        place.latitude,
        place.longitude,
      );
    return row as unknown as Location | undefined;
  }

  /** Returns false when there was nothing to remove. */
  remove(id: number): boolean {
    return this.db.prepare('DELETE FROM locations WHERE id = ?').run(id).changes > 0;
  }
}
