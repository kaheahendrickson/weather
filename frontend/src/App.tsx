import { ArrowPathIcon } from '@heroicons/react/20/solid'
import { MapPinIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState } from 'react'
import {
  addLocation,
  ApiError,
  getWeather,
  listLocations,
  removeLocation,
  type SavedLocation,
} from './api'
import { AddCity } from './AddCity'
import { CityCard, type WeatherState } from './CityCard'
import { errorMessage, type Unit } from './format'
import { Notice } from './Notice'

const UNIT_KEY = 'weather-unit'

export default function App() {
  const [locations, setLocations] = useState<SavedLocation[] | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [removeError, setRemoveError] = useState<{ title: string; message: string } | null>(null)
  const [removing, setRemoving] = useState<number[]>([])
  const [weather, setWeather] = useState<Record<number, WeatherState>>({})
  const [unit, setUnit] = useState<Unit>(() =>
    localStorage.getItem(UNIT_KEY) === 'F' ? 'F' : 'C',
  )

  // Each city loads on its own, so one failure doesn't take down the others.
  const loadWeather = useCallback(async (id: number) => {
    const update = (state: WeatherState) =>
      setWeather((all) => ({ ...all, [id]: { ...all[id], ...state } }))
    update({ loading: true })
    try {
      update({ loading: false, data: await getWeather(id), error: undefined })
    } catch (e) {
      update({ loading: false, error: errorMessage(e) })
    }
  }, [])

  const loadList = useCallback(async () => {
    setListError(null)
    try {
      const saved = await listLocations()
      setLocations(saved)
      saved.forEach((location) => void loadWeather(location.id))
    } catch (e) {
      setListError(errorMessage(e))
    }
  }, [loadWeather])

  useEffect(() => {
    void loadList()
  }, [loadList])

  async function handleAdd(query: string, placeId?: number) {
    const added = await addLocation(query, placeId)
    setLocations((all) => [...(all ?? []), added])
    void loadWeather(added.id)
  }

  async function handleRemove(location: SavedLocation) {
    setRemoveError(null)
    setRemoving((ids) => [...ids, location.id])
    try {
      await removeLocation(location.id)
    } catch (e) {
      // A 404 means it's already gone, for example removed in another tab.
      if (!(e instanceof ApiError && e.status === 404)) {
        setRemoveError({ title: `${location.name} is still on your list`, message: errorMessage(e) })
        return
      }
    } finally {
      setRemoving((ids) => ids.filter((id) => id !== location.id))
    }
    setLocations((all) => all?.filter((l) => l.id !== location.id) ?? null)
  }

  function changeUnit(next: Unit) {
    setUnit(next)
    localStorage.setItem(UNIT_KEY, next)
  }

  const refreshing = locations?.some((l) => weather[l.id]?.loading) ?? false

  const otherUnit = unit === 'C' ? 'F' : 'C'

  return (
    <>
      <header className="topbar">
        <h1 className="title">Weather</h1>
        <div className="topbar-end">
          <button
            type="button"
            className="btn btn-tertiary"
            onClick={() => changeUnit(otherUnit)}
          >
            Show °{otherUnit}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => locations?.forEach((l) => void loadWeather(l.id))}
            disabled={!locations?.length || refreshing}
          >
            <ArrowPathIcon className="icon" />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <main className="page">
        {listError ? (
          <Notice
            tone="danger"
            title="Your cities didn’t load"
            message={listError}
            onRetry={() => void loadList()}
          />
        ) : locations === null ? (
          <p className="secondary" role="status">
            Loading your cities…
          </p>
        ) : (
          <>
            <AddCity onAdd={handleAdd} />
            {removeError && (
              <Notice tone="danger" title={removeError.title} message={removeError.message} />
            )}
            {locations.length === 0 ? (
              <div className="empty">
                <span className="icon-shape">
                  <MapPinIcon className="icon icon-lg" />
                </span>
                <p>When you add a city, its weather shows up here.</p>
              </div>
            ) : (
              <div className="cities">
                {locations.map((location) => (
                  <CityCard
                    key={location.id}
                    location={location}
                    weather={weather[location.id] ?? { loading: true }}
                    unit={unit}
                    removing={removing.includes(location.id)}
                    onRetry={() => void loadWeather(location.id)}
                    onRemove={() => void handleRemove(location)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        <footer className="tertiary">
          Weather data by{' '}
          <a className="link" href="https://open-meteo.com/">
            Open-Meteo.com
          </a>
        </footer>
      </main>
    </>
  )
}
