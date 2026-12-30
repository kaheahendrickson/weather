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
    // Added after the first version, so older database files don't have it yet.
    const columns = this.db.prepare('PRAGMA table_info(locations)').all();
    if (!columns.some((column) => column.name === 'removed')) {
      this.db.exec('ALTER TABLE locations ADD COLUMN removed INTEGER NOT NULL DEFAULT 0');
    }
  }

  onModuleDestroy() {
    this.db.close();
  }

  findAll(): Location[] {
    const rows = this.db
      .prepare(`SELECT ${COLUMNS} FROM locations WHERE removed = 0 ORDER BY id`)
      .all();
    return rows as unknown as Location[];
  }

  findOne(id: number): Location | undefined {
    const row = this.db
      .prepare(`SELECT ${COLUMNS} FROM locations WHERE id = ? AND removed = 0`)
      .get(id);
    return row as unknown as Location | undefined;
  }

  /** Returns undefined when the place is already saved. */
  add(place: Place): Location | undefined {
    this.db
      .prepare('DELETE FROM locations WHERE place_id = ? AND removed = 1')
      .run(place.placeId);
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

  /**
   * Hides the city rather than deleting it, so it can be restored to the same place in
   * the list. Only the latest removal is kept. Returns false when there was nothing to
   * remove.
   */
  remove(id: number): boolean {
    const { changes } = this.db
      .prepare('UPDATE locations SET removed = 1 WHERE id = ? AND removed = 0')
      .run(id);
    if (changes === 0) return false;
    this.db.prepare('DELETE FROM locations WHERE removed = 1 AND id <> ?').run(id);
    return true;
  }

  /** Returns undefined when the city isn't the latest one removed. */
  restore(id: number): Location | undefined {
    const row = this.db
      .prepare(
        `UPDATE locations SET removed = 0 WHERE id = ? AND removed = 1 RETURNING ${COLUMNS}`,
      )
      .get(id);
    return row as unknown as Location | undefined;
  }
}
