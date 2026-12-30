import type { Place, Weather } from './api'

export type Unit = 'C' | 'F'

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again in a minute.'

export const regionLabel = (place: Place) =>
  [place.region, place.country]
    .filter((part) => part && part !== place.name)
    .join(', ')

/** Just enough to tell two cities with the same name apart. */
export const shortRegion = ({ name, region, country }: Place) =>
  (region !== name && region) || country || ''

/** False for a number that is missing, which the page shows as a dash. */
const isNumber = (value: number | null): value is number => Number.isFinite(value)

// The API always speaks metric; conversion is only a display concern.
export function temperature(celsius: number | null, unit: Unit) {
  if (!isNumber(celsius)) return '–'
  const value = Math.round(unit === 'F' ? celsius * 1.8 + 32 : celsius)
  // A real minus sign, because a hyphen between a high and a low reads as a range.
  return `${value < 0 ? '−' : ''}${Math.abs(value)}°`
}

export function windSpeed(kmh: number | null, unit: Unit) {
  if (!isNumber(kmh)) return '–'
  return unit === 'F' ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`
}

export const percent = (value: number | null) =>
  isNumber(value) ? `${Math.round(value)}%` : '–'

/** With the day, unless that is today. */
export const updatedTime = (time: Date, now: number) =>
  time.toLocaleString([], {
    weekday: time.toDateString() === new Date(now).toDateString() ? undefined : 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

/** What the clock in the city says now, or the time of its weather when that isn't known. */
export const cityNow = (now: number, { current, utcOffsetSeconds }: Weather) =>
  utcOffsetSeconds === undefined
    ? current.time
    : new Date(now + utcOffsetSeconds * 1000).toISOString().slice(0, 16)

// Open-Meteo sends times that are already local to the city, with no offset.
// Reading and printing them as UTC keeps the browser's own time zone out of it.
export const cityTime = (iso: string) =>
  new Date(`${iso}Z`).toLocaleString([], {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })

export const weekday = (date: string) =>
  new Date(`${date}T00:00Z`).toLocaleDateString([], { weekday: 'short', timeZone: 'UTC' })
