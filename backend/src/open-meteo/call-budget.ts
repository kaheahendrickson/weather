import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Database } from '../database.js';
import { readSettings } from './settings.js';

/** What a call is for. `featured` is the weather of the cities everyone sees. */
export type Purpose = 'search' | 'visitor' | 'featured';

interface Allowance {
  minute: number;
  hour: number;
  day: number;
}

// Open-Meteo's free limits are 600, 5,000 and 10,000. https://open-meteo.com/en/terms
const TOTAL: Allowance = { minute: 480, hour: 4_000, day: 8_000 };
// Searches and visitors' own cities can't use everything up. What is left is always enough for
// the featured cities: 20 of them, every 15 minutes, take 1,920 requests a day, or 2,112 calls.
const SHARES: Partial<Record<Purpose, Allowance>> = {
  search: { minute: 180, hour: 1_500, day: 2_800 },
  visitor: { minute: 180, hour: 1_500, day: 2_800 },
};
const PERIODS = { minute: 1, hour: 60, day: 24 * 60 };

export class BusyException extends ServiceUnavailableException {
  constructor() {
    super('The weather service is busy right now. Try again in a few minutes.');
  }
}

/** Keeps calls to Open-Meteo under its limits. Counted in SQLite, so a restart doesn't reset it. */
@Injectable()
export class CallBudget {
  private readonly enabled = readSettings().limits;

  constructor(private readonly db: Database) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS open_meteo_calls (
        minute  INTEGER NOT NULL,
        purpose TEXT NOT NULL,
        calls   INTEGER NOT NULL,
        PRIMARY KEY (minute, purpose)
      ) WITHOUT ROWID
    `);
  }

  /** Counts a request, which can cost more than one call, or throws when there is no room for it. */
  spend(purpose: Purpose, cost = 1): void {
    if (!this.enabled) return;
    const minute = Math.floor(Date.now() / 60_000);
    const share = SHARES[purpose];
    for (const period of ['minute', 'hour', 'day'] as const) {
      // Whole minutes are counted, so one more is included to cover the full period.
      const since = minute - PERIODS[period];
      const used = this.usedSince(since);
      if (used.total >= TOTAL[period]) throw new BusyException();
      if (share && (used[purpose] ?? 0) >= share[period]) throw new BusyException();
    }
    this.db.prepare('DELETE FROM open_meteo_calls WHERE minute < ?').run(minute - PERIODS.day);
    this.db
      .prepare(
        `INSERT INTO open_meteo_calls VALUES (?, ?, ?)
         ON CONFLICT DO UPDATE SET calls = calls + excluded.calls`,
      )
      .run(minute, purpose, cost);
  }

  private usedSince(minute: number): { total: number } & Partial<Record<Purpose, number>> {
    const rows = this.db
      .prepare(
        'SELECT purpose, SUM(calls) AS calls FROM open_meteo_calls WHERE minute >= ? GROUP BY purpose',
      )
      .all(minute) as unknown as { purpose: Purpose; calls: number }[];
    return {
      ...Object.fromEntries(rows.map(({ purpose, calls }) => [purpose, calls])),
      total: rows.reduce((sum, { calls }) => sum + calls, 0),
    };
  }
}
