import type { Place } from './api'

const KEY = 'weather-cities'
export const MAX_OWN_CITIES = 20

const isText = (value: unknown) => value === null || typeof value === 'string'

function isPlace(value: unknown): value is Place {
  if (typeof value !== 'object' || value === null) return false
  const place = value as Record<string, unknown>
  return (
    Number.isInteger(place.placeId) &&
    typeof place.name === 'string' &&
    isText(place.region) &&
    isText(place.country) &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude)
  )
}

/** The cities this visitor saved in this browser. Anything unreadable is left out. */
export function readOwnCities(): Place[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter(isPlace).slice(0, MAX_OWN_CITIES) : []
  } catch {
    return []
  }
}

/** Throws a message for the user when the browser won't store it. */
export function writeOwnCities(places: Place[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(places))
  } catch {
    throw new Error('This browser won’t save cities. Check its privacy settings.')
  }
}

/** Calls back when another tab changes the list. Returns the unsubscribe function. */
export function watchOwnCities(onChange: () => void) {
  const listener = (event: StorageEvent) => {
    // The key is null when all storage was cleared.
    if (event.key === KEY || event.key === null) onChange()
  }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}
