import { Throttle, ThrottlerModule } from '@nestjs/throttler';
import { readSettings } from '../open-meteo/settings.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Limits per visitor address. Each route is counted on its own, in memory.
export const VisitorLimitsModule = ThrottlerModule.forRootAsync({
  useFactory: () => {
    const { limits } = readSettings();
    return {
      throttlers: [
        { name: 'minute', ttl: MINUTE, limit: 120 },
        { name: 'hour', ttl: HOUR, limit: 2_000 },
        { name: 'day', ttl: DAY, limit: 10_000 },
      ],
      skipIf: () => !limits,
      errorMessage: 'Too many requests. Wait a few minutes, then try again.',
    };
  },
});

/** Searches run while someone types, and most reach Open-Meteo. */
export const SEARCH_LIMIT = Throttle({
  minute: { limit: 40, ttl: MINUTE },
  hour: { limit: 200, ttl: HOUR },
  day: { limit: 1_000, ttl: DAY },
});

/** Weather for any place, so a script could keep asking for new ones. A page can show 40 cities. */
export const ANY_PLACE_LIMIT = Throttle({
  minute: { limit: 240, ttl: MINUTE },
  hour: { limit: 1_200, ttl: HOUR },
  day: { limit: 2_000, ttl: DAY },
});
