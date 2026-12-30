import type { Place } from './api'
import { isSnow } from './WeatherIcon'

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
  // A real minus sign, because a hyphen between a high and a low reads as a range.
  return `${value < 0 ? '−' : ''}${Math.abs(value)}°`
}

export function windSpeed(kmh: number | null, unit: Unit) {
  if (kmh === null) return '–'
  return unit === 'F' ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`
}

export const percent = (value: number | null) =>
  value === null ? '–' : `${Math.round(value)}%`

export const precipitationKind = (code: number | null) => (isSnow(code) ? 'snow' : 'rain')

export const clockTime = (time: Date) =>
  time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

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
