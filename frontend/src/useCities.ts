import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getFeaturedWeather,
  getWeather,
  listFeatured,
  searchCities,
  type FeaturedCity,
  type Place,
  type Weather,
} from './api'
import { errorMessage, regionLabel } from './format'
import { MAX_OWN_CITIES, readOwnCities, watchOwnCities, writeOwnCities } from './ownCities'
import { useNow } from './useNow'

const MINUTE = 60_000
// The backend has a new copy after this long.
const REFRESH_MS = 15 * MINUTE
// Also the wait after a failure, so an outage doesn't use up the visitor's request limit.
const MIN_REFRESH_GAP_MS = 5 * MINUTE
// Long enough to see that a retry happened, when the answer comes at once.
const MIN_RETRY_MS = 600

export interface WeatherState {
  loading: boolean
  /** Kept while refreshing and after a failed refresh, so a city never blanks. */
  data?: Weather
  failed?: boolean
  /** The user asked again, and that failed too. */
  retried?: boolean
  /** An answer came, but it can't be drawn. */
  unreadable?: boolean
}

export interface City {
  place: Place | FeaturedCity
  weather: WeatherState
}

interface Removed {
  place: Place
  index: number
}

export interface Toast {
  message: string
  /** What Undo brings back, in the order it was removed. */
  removed?: Removed[]
  /** Set after a removal by keyboard, which leaves the focus on nothing. */
  focusUndo?: boolean
}

/** A city to bring into view, because it was just added or brought back. */
export interface Spotlight {
  placeId: number
}

function removedMessage(removed: Removed[]) {
  const names = removed.map(({ place }) => place.name)
  return `${names.length > 2 ? `${names.length} cities` : names.join(' and ')} removed`
}

const isFeatured = (place: Place | FeaturedCity): place is FeaturedCity => 'id' in place

/**
 * The featured cities, which everyone sees and nobody changes here, and the visitor's own,
 * which stay in this browser.
 */
export function useCities() {
  const [featured, setFeatured] = useState<FeaturedCity[] | null>(null)
  const [featuredFailed, setFeaturedFailed] = useState(false)
  const [own, setOwn] = useState<Place[]>(readOwnCities)
  const [weather, setWeather] = useState<Record<number, WeatherState>>({})
  const [toast, setToast] = useState<Toast | null>(null)
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null)

  const now = useNow()
  const askedAt = useRef(new Map<number, number>())

  // Each city loads on its own, so one failure doesn't take down the others.
  const loadWeather = useCallback(async (place: Place | FeaturedCity, retry = false) => {
    askedAt.current.set(place.placeId, Date.now())
    const update = (state: WeatherState) =>
      setWeather((all) => ({ ...all, [place.placeId]: { ...all[place.placeId], ...state } }))
    update({ loading: true })
    const pause = new Promise((resolve) => setTimeout(resolve, retry ? MIN_RETRY_MS : 0))
    try {
      const data = await (isFeatured(place) ? getFeaturedWeather(place.id) : getWeather(place))
      await pause
      update({ loading: false, data, failed: data.stale, retried: retry && data.stale })
    } catch {
      await pause
      update({ loading: false, failed: true, retried: retry })
    }
  }, [])

  const loadFeatured = useCallback(async () => {
    setFeaturedFailed(false)
    try {
      setFeatured(await listFeatured())
    } catch {
      setFeaturedFailed(true)
    }
  }, [])

  useEffect(() => {
    void loadFeatured()
  }, [loadFeatured])

  useEffect(() => watchOwnCities(() => setOwn(readOwnCities())), [])

  // A city that is featured later is shown once, as a featured one.
  const featuredIds = new Set(featured?.map((place) => place.placeId))
  const visibleOwn = own.filter((place) => !featuredIds.has(place.placeId))
  // Wait for the featured cities, so a city in both lists isn't loaded twice.
  const ready = featured !== null || featuredFailed
  const shown = ready ? [...visibleOwn, ...(featured ?? [])] : []

  // Loads each city once when it first appears, also when it was added in another tab.
  const missing = shown.filter((place) => !weather[place.placeId])
  useEffect(() => {
    missing.forEach((place) => void loadWeather(place))
  }, [missing.map((place) => place.placeId).join()])

  // Keeps a page that stays open up to date. `now` only moves while the page is visible.
  useEffect(() => {
    for (const place of shown) {
      const state = weather[place.placeId]
      if (!state || state.loading) continue
      const sinceAsked = Date.now() - (askedAt.current.get(place.placeId) ?? 0)
      const age = state.data ? Date.now() - Date.parse(state.data.fetchedAt) : Infinity
      const due = state.failed || age >= REFRESH_MS
      // The last part is for a computer whose clock is behind the server's.
      if ((due && sinceAsked >= MIN_REFRESH_GAP_MS) || sinceAsked >= REFRESH_MS) {
        void loadWeather(place)
      }
    }
  }, [now])

  /** Reads the list again first, because another tab may have changed it. */
  function changeOwn(change: (places: Place[]) => Place[]) {
    const next = change(readOwnCities())
    writeOwnCities(next)
    setOwn(next)
  }

  /** Rejects with a message for the user when the city can't be added. */
  async function add(query: string, picked?: Place) {
    const place = picked ?? (await searchCities(query))[0]
    if (!place) throw new Error(`No city matches “${query}”. Check the spelling.`)
    changeOwn((places) => {
      if (featuredIds.has(place.placeId) || places.some((own) => own.placeId === place.placeId)) {
        const label = [place.name, regionLabel(place)].filter(Boolean).join(', ')
        throw new Error(`${label} is already on your list.`)
      }
      if (places.length >= MAX_OWN_CITIES) {
        throw new Error(`Your list is full at ${MAX_OWN_CITIES} cities. Remove one first.`)
      }
      return [...places, place]
    })
    setSpotlight({ placeId: place.placeId })
  }

  function removeOwn(place: Place, byKeyboard: boolean) {
    let index = 0
    try {
      changeOwn((places) => {
        index = Math.max(0, places.findIndex((own) => own.placeId === place.placeId))
        return places.filter((own) => own.placeId !== place.placeId)
      })
    } catch (error) {
      setToast({ message: errorMessage(error) })
      return
    }
    // The next city moves under the pointer, so a second one is easily removed by accident.
    // Undo covers every removal since the message appeared.
    const removed = [...(toast?.removed ?? []), { place, index }]
    setToast({ message: removedMessage(removed), removed, focusUndo: byKeyboard })
  }

  function undoRemove(removed: Removed[]) {
    setToast(null)
    try {
      changeOwn((places) =>
        // Latest first, because each index is from the list as it was at that moment.
        removed.reduceRight((list, { place, index }) => {
          const back = list.some((own) => own.placeId === place.placeId)
          if (back || list.length >= MAX_OWN_CITIES) return list
          return [...list.slice(0, index), place, ...list.slice(index)]
        }, places),
      )
      setSpotlight({ placeId: removed[0]!.place.placeId })
    } catch (error) {
      setToast({ message: errorMessage(error) })
    }
  }

  const withWeather = (place: Place | FeaturedCity): City => ({
    place,
    weather: weather[place.placeId] ?? { loading: true },
  })
  const cities = shown.map(withWeather)

  // Cities can be fetched at different times. The oldest is true for all of them. Those
  // that couldn't be refreshed show their own time.
  const fetchTimes = cities
    .flatMap(({ weather: { data, failed } }) => (data && !failed ? [Date.parse(data.fetchedAt)] : []))
    .filter(Number.isFinite)

  return {
    now,
    ready,
    own: ready ? visibleOwn.map(withWeather) : [],
    featured: (featured ?? []).map(withWeather),
    featuredFailed,
    updatedAt: fetchTimes.length > 0 ? new Date(Math.min(...fetchTimes)) : null,
    loading: !ready || cities.some((city) => city.weather.loading),
    toast,
    dismissToast: useCallback(() => setToast(null), []),
    undoRemove,
    spotlight,
    clearSpotlight: useCallback(() => setSpotlight(null), []),
    loadFeatured,
    retry: (place: Place | FeaturedCity) => void loadWeather(place, true),
    refresh: () => shown.forEach((place) => void loadWeather(place)),
    add,
    /** Undefined for a featured city, which visitors can't remove. */
    remover: (place: Place | FeaturedCity) =>
      isFeatured(place) ? undefined : (byKeyboard: boolean) => removeOwn(place, byKeyboard),
  }
}
