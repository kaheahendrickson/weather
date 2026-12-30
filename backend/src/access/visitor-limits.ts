import { Throttle } from '@nestjs/throttler';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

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
