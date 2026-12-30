import { useCallback, useEffect, useState } from 'react'
import {
  addFeatured,
  ApiError,
  checkPassword,
  getFeaturedWeather,
  getWeather,
  listFeatured,
  removeFeatured,
  restoreFeatured,
  searchCities,
  type FeaturedCity,
  type Place,
  type Weather,
} from './api'
import { errorMessage, regionLabel } from './format'
import { MAX_OWN_CITIES, readOwnCities, watchOwnCities, writeOwnCities } from './ownCities'

export interface WeatherState {
  loading: boolean
  /** Kept while refreshing and after a failed refresh, so a city never blanks. */
  data?: Weather
  failed?: boolean
}

export interface City {
  place: Place | FeaturedCity
  weather: WeatherState
}

export interface Toast {
  message: string
  undo?: () => void
}

const TOAST_MS = 10_000
// Kept until the tab closes.
const PASSWORD_KEY = 'weather-owner'

const isFeatured = (place: Place | FeaturedCity): place is FeaturedCity => 'id' in place

/**
 * The featured cities, which everyone sees and only the owner changes, and the visitor's own,
 * which stay in this browser. A signed-in owner works on the featured cities instead.
 */
export function useCities() {
  const [featured, setFeatured] = useState<FeaturedCity[] | null>(null)
  const [featuredFailed, setFeaturedFailed] = useState(false)
  const [own, setOwn] = useState<Place[]>(readOwnCities)
  const [password, setPassword] = useState(() => sessionStorage.getItem(PASSWORD_KEY))
  const [weather, setWeather] = useState<Record<number, WeatherState>>({})
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])

  // Each city loads on its own, so one failure doesn't take down the others.
  const loadWeather = useCallback(async (place: Place | FeaturedCity) => {
    const update = (state: WeatherState) =>
      setWeather((all) => ({ ...all, [place.placeId]: { ...all[place.placeId], ...state } }))
    update({ loading: true })
    try {
      const data = await (isFeatured(place) ? getFeaturedWeather(place.id) : getWeather(place))
      update({ loading: false, data, failed: data.stale })
    } catch {
      update({ loading: false, failed: true })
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

  // A city the owner featured later is shown once, as a featured one.
  const featuredIds = new Set(featured?.map((place) => place.placeId))
  const visibleOwn = password ? [] : own.filter((place) => !featuredIds.has(place.placeId))
  // Wait for the featured cities, so a city in both lists isn't loaded twice.
  const ready = featured !== null || featuredFailed
  const shown = ready ? [...visibleOwn, ...(featured ?? [])] : []

  // Loads each city once when it first appears, also when it was added in another tab.
  const missing = shown.filter((place) => !weather[place.placeId])
  useEffect(() => {
    missing.forEach((place) => void loadWeather(place))
  }, [missing.map((place) => place.placeId).join()])

  /** Reads the list again first, because another tab may have changed it. */
  function changeOwn(change: (places: Place[]) => Place[]) {
    const next = change(readOwnCities())
    writeOwnCities(next)
    setOwn(next)
  }

  /** A changed password signs the owner out. */
  async function asOwner<T>(action: (password: string) => Promise<T>): Promise<T> {
    try {
      return await action(password!)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        signOut()
        throw new Error('You’ve been signed out. Sign in again.')
      }
      throw error
    }
  }

  /** Rejects with a message for the user when the city can't be added. */
  async function add(query: string, picked?: Place) {
    if (password) {
      const added = await asOwner((secret) => addFeatured(secret, query, picked?.placeId))
      setFeatured((all) => [...(all ?? []), added])
      return
    }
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
  }

  function removeOwn(place: Place) {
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
    const undo = () => {
      setToast(null)
      try {
        changeOwn((places) => {
          const back = places.some((own) => own.placeId === place.placeId)
          if (back || places.length >= MAX_OWN_CITIES) return places
          return [...places.slice(0, index), place, ...places.slice(index)]
        })
      } catch (error) {
        setToast({ message: errorMessage(error) })
      }
    }
    setToast({ message: `${place.name} removed`, undo })
  }

  async function removeFromFeatured({ id, name }: FeaturedCity) {
    try {
      await asOwner((secret) => removeFeatured(secret, id))
    } catch (error) {
      // A 404 means it's already gone, for example removed in another tab.
      if (!(error instanceof ApiError && error.status === 404)) {
        setToast({
          message:
            error instanceof ApiError
              ? `${name} wasn’t removed. Try again in a minute.`
              : errorMessage(error),
        })
        return
      }
    }
    setFeatured((all) => all?.filter((city) => city.id !== id) ?? null)
    setToast({ message: `${name} removed`, undo: () => void restore(id) })
  }

  async function restore(id: number) {
    setToast(null)
    try {
      const restored = await asOwner((secret) => restoreFeatured(secret, id))
      // Ids follow the order cities were added in, which is the order of the list.
      setFeatured((all) => [...(all ?? []), restored].sort((a, b) => a.id - b.id))
    } catch (error) {
      setToast({ message: errorMessage(error) })
    }
  }

  /** Rejects with a message for the user when the password is wrong. */
  async function signIn(given: string) {
    await checkPassword(given)
    sessionStorage.setItem(PASSWORD_KEY, given)
    setPassword(given)
  }

  function signOut() {
    sessionStorage.removeItem(PASSWORD_KEY)
    setPassword(null)
  }

  const withWeather = (place: Place | FeaturedCity): City => ({
    place,
    weather: weather[place.placeId] ?? { loading: true },
  })
  const cities = shown.map(withWeather)

  // Cities can be fetched at different times. The oldest is true for all of them. Those
  // that couldn't be refreshed show their own time.
  const fetchTimes = cities.flatMap(({ weather: { data, failed } }) =>
    data && !failed ? [Date.parse(data.fetchedAt)] : [],
  )

  return {
    ready,
    own: ready ? visibleOwn.map(withWeather) : [],
    featured: (featured ?? []).map(withWeather),
    featuredFailed,
    updatedAt: fetchTimes.length > 0 ? new Date(Math.min(...fetchTimes)) : null,
    loading: !ready || cities.some((city) => city.weather.loading),
    toast,
    dismissToast: () => setToast(null),
    loadFeatured,
    loadWeather,
    refresh: () => shown.forEach((place) => void loadWeather(place)),
    add,
    /** Undefined when this visitor can't remove the city. */
    remover: (place: Place | FeaturedCity) => {
      if (!isFeatured(place)) return () => removeOwn(place)
      return password ? () => void removeFromFeatured(place) : undefined
    },
    isOwner: password !== null,
    signIn,
    signOut,
  }
}
