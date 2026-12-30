export interface Place {
  placeId: number
  name: string
  region: string | null
  country: string | null
  latitude: number
  longitude: number
}

/** One of the featured cities, which everyone sees. */
export interface FeaturedCity extends Place {
  id: number
}

export interface Weather {
  fetchedAt: string
  /** Due for a refresh, but Open-Meteo didn't answer the backend. */
  stale: boolean
  /** Missing from a backend that is older than this page, as during a deploy. */
  utcOffsetSeconds?: number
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
    /** Missing from an older backend too. */
    precipitationKind?: 'rain' | 'snow'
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

const SERVER_DOWN = 'The server isn’t answering. Try again in a minute.'

// The host puts an idle backend to sleep, and the request that wakes it can fail.
const WAKE_UP_MS = 3_000

async function request<T>(path: string, init?: RequestInit, retry = true): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, init)
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new ApiError(SERVER_DOWN)
  }
  if (response.status === 204) return undefined as T

  const body = await response.json().catch(() => null)
  // Errors from the backend carry their status code. Without it, a proxy in between answered,
  // because the backend is asleep or down.
  if (response.status >= 500 && !body?.statusCode) {
    if (!retry) throw new ApiError(SERVER_DOWN, response.status)
    await new Promise((resolve) => setTimeout(resolve, WAKE_UP_MS))
    return request(path, init, false)
  }
  if (!response.ok || body === null) {
    const fallback = 'Something went wrong. Try again in a minute.'
    // The API sends one message, or a list of them for invalid input.
    const [message = fallback] = [body?.message].flat()
    throw new ApiError(message, response.status)
  }
  return body as T
}

export const searchCities = (query: string, signal?: AbortSignal) =>
  request<Place[]>(`/cities?q=${encodeURIComponent(query)}`, { signal })

export const listFeatured = () => request<FeaturedCity[]>('/locations')

export const getFeaturedWeather = (id: number) => request<Weather>(`/locations/${id}/weather`)

export const getWeather = ({ latitude, longitude }: Place) =>
  request<Weather>(`/weather?latitude=${latitude}&longitude=${longitude}`)
