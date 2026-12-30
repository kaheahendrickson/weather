export interface Place {
  placeId: number
  name: string
  region: string | null
  country: string | null
}

export interface SavedLocation extends Place {
  id: number
}

export interface Weather {
  fetchedAt: string
  /** Due for a refresh, but Open-Meteo didn't answer the backend. */
  stale: boolean
  current: {
    time: string
    temperature: number | null
    feelsLike: number | null
    humidity: number | null
    windSpeed: number | null
    weatherCode: number | null
    description: string
    isDay: boolean
  }
  daily: {
    date: string
    weatherCode: number | null
    description: string
    high: number | null
    low: number | null
    precipitationChance: number | null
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
    // The API sends one message, or a list of them for invalid input.
    const [message = fallback] = [body?.message].flat()
    throw new ApiError(message, response.status)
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
    body: JSON.stringify({ query, placeId }),
  })

export const removeLocation = (id: number) =>
  request<void>(`/locations/${id}`, { method: 'DELETE' })

/** Undoes the latest removal. */
export const restoreLocation = (id: number) =>
  request<SavedLocation>(`/locations/${id}/restore`, { method: 'POST' })

export const getWeather = (id: number) => request<Weather>(`/locations/${id}/weather`)
