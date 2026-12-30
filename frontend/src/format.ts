import type { Place } from './api'

export type Unit = 'C' | 'F'

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again in a minute.'

export const regionLabel = (place: Place) =>
  [place.region, place.country]
    .filter((part) => part && part !== place.name)
    .join(', ')

// The API always speaks metric; conversion is only a display concern.
export function temperature(celsius: number | null, unit: Unit) {
  if (celsius === null) return '–'
  const value = Math.round(unit === 'F' ? celsius * 1.8 + 32 : celsius)
  // Adding 0 turns -0 into 0.
  return `${value + 0}°`
}

export function windSpeed(kmh: number | null, unit: Unit) {
  if (kmh === null) return '–'
  return unit === 'F' ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`
}

export const percent = (value: number | null) =>
  value === null ? '–' : `${Math.round(value)}%`

// Open-Meteo sends times that are already local to the city, with no offset.
// Reading and printing them as UTC keeps the browser's own time zone out of it.
export const localTime = (iso: string) =>
  new Date(`${iso}Z`).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })

export const weekday = (date: string) =>
  new Date(`${date}T00:00Z`).toLocaleDateString([], { weekday: 'short', timeZone: 'UTC' })
