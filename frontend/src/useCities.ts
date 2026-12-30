import { useCallback, useEffect, useState } from 'react'
import {
  addLocation,
  ApiError,
  getWeather,
  listLocations,
  removeLocation,
  restoreLocation,
  type SavedLocation,
  type Weather,
} from './api'
import { errorMessage } from './format'

export interface WeatherState {
  loading: boolean
  /** Kept while refreshing and after a failed refresh, so a city never blanks. */
  data?: Weather
  failed?: boolean
}

export interface City {
  location: SavedLocation
  weather: WeatherState
}

export interface Toast {
  message: string
  undo?: () => void
}

const TOAST_MS = 10_000

/** Saved cities, their weather, and everything the user can do to them. */
export function useCities() {
  const [locations, setLocations] = useState<SavedLocation[] | null>(null)
  const [listFailed, setListFailed] = useState(false)
  const [weather, setWeather] = useState<Record<number, WeatherState>>({})
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])

  // Each city loads on its own, so one failure doesn't take down the others.
  const loadWeather = useCallback(async (id: number) => {
    const update = (state: WeatherState) =>
      setWeather((all) => ({ ...all, [id]: { ...all[id], ...state } }))
    update({ loading: true })
    try {
      update({ loading: false, data: await getWeather(id), failed: false })
      setUpdatedAt(new Date())
    } catch {
      update({ loading: false, failed: true })
    }
  }, [])

  const loadList = useCallback(async () => {
    setListFailed(false)
    try {
      const saved = await listLocations()
      setLocations(saved)
      saved.forEach(({ id }) => void loadWeather(id))
    } catch {
      setListFailed(true)
    }
  }, [loadWeather])

  useEffect(() => {
    void loadList()
  }, [loadList])

  /** Rejects with a message for the user when the city can't be added. */
  async function add(query: string, placeId?: number) {
    const added = await addLocation(query, placeId)
    setLocations((all) => [...(all ?? []), added])
    void loadWeather(added.id)
  }

  async function remove({ id, name }: SavedLocation) {
    try {
      await removeLocation(id)
    } catch (error) {
      // A 404 means it's already gone, for example removed in another tab.
      if (!(error instanceof ApiError && error.status === 404)) {
        setToast({ message: `${name} wasn’t removed. Try again in a minute.` })
        return
      }
    }
    setLocations((all) => all?.filter((location) => location.id !== id) ?? null)
    setToast({ message: `${name} removed`, undo: () => void restore(id) })
  }

  async function restore(id: number) {
    setToast(null)
    try {
      const restored = await restoreLocation(id)
      // Ids follow the order cities were added in, which is the order of the list.
      setLocations((all) => [...(all ?? []), restored].sort((a, b) => a.id - b.id))
    } catch (error) {
      setToast({ message: errorMessage(error) })
    }
  }

  const cities: City[] | null =
    locations?.map((location) => ({
      location,
      weather: weather[location.id] ?? { loading: true },
    })) ?? null

  return {
    cities,
    listFailed,
    updatedAt,
    loading: cities?.some((city) => city.weather.loading) ?? !listFailed,
    toast,
    dismissToast: () => setToast(null),
    loadList,
    loadWeather,
    refresh: () => locations?.forEach(({ id }) => void loadWeather(id)),
    add,
    remove,
  }
}
