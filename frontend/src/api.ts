export interface Place {
  place_id: number
  name: string
  region: string | null
  country: string | null
}

export interface SavedLocation extends Place {
  id: number
}

export interface Weather {
  current: {
    time: string
    temperature: number | null
    feels_like: number | null
    humidity: number | null
    wind_speed: number | null
    weather_code: number | null
    description: string
    is_day: boolean
  }
  daily: {
    date: string
    weather_code: number | null
    description: string
    high: number | null
    low: number | null
    precipitation_chance: number | null
  }[]
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
  }
}

const SERVER_DOWN = 'The server isn’t answering. Check that the backend is running, then try again.'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, init)
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new ApiError(SERVER_DOWN)
  }
  if (response.status === 204) return undefined as T

  const body = await response.json().catch(() => null)
  if (!response.ok || body === null) {
    // Vite's proxy answers with an empty 5xx when the backend is down.
    const fallback =
      response.status >= 500 ? SERVER_DOWN : 'Something went wrong. Try again in a minute.'
    const detail = body?.detail
    throw new ApiError(typeof detail === 'string' ? detail : fallback, response.status)
  }
  return body as T
}

export const searchCities = (query: string, signal: AbortSignal) =>
  request<Place[]>(`/cities?q=${encodeURIComponent(query)}`, { signal })

export const listLocations = () => request<SavedLocation[]>('/locations')

export const addLocation = (query: string, placeId?: number) =>
  request<SavedLocation>('/locations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, place_id: placeId }),
  })

export const removeLocation = (id: number) =>
  request<void>(`/locations/${id}`, { method: 'DELETE' })

export const getWeather = (id: number) => request<Weather>(`/locations/${id}/weather`)
