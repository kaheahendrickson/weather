import { ExclamationCircleIcon } from '@heroicons/react/16/solid'
import { MagnifyingGlassIcon } from '@heroicons/react/20/solid'
import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { searchCities, type Place } from './api'
import { errorMessage, regionLabel } from './format'

interface Props {
  onAdd: (query: string, placeId?: number) => Promise<void>
}

const SEARCH_DELAY_MS = 250

export function AddCity({ onAdd }: Props) {
  const [query, setQuery] = useState('')
  // Matches remember the query they belong to, so stale ones are never offered.
  const [found, setFound] = useState<{ query: string; places: Place[] }>({ query: '', places: [] })
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmed = query.trim()
  const matches = open && !adding && found.query === trimmed ? found.places : []

  useEffect(() => {
    if (trimmed.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchCities(trimmed, controller.signal)
        .then((places) => {
          setFound({ query: trimmed, places })
          setActive(-1)
        })
        // Suggestions are a convenience. If they fail, submitting still works
        // and reports the real error.
        .catch(() => {})
    }, SEARCH_DELAY_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [trimmed])

  async function add(place?: Place) {
    if (adding) return
    if (!trimmed) {
      setError('Enter a city name.')
      return
    }
    setAdding(true)
    setError(null)
    try {
      await onAdd(trimmed, place?.place_id)
      setQuery('')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setAdding(false)
      setOpen(false)
      setActive(-1)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void add(matches[active])
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      setOpen(false)
      setActive(-1)
    } else if (matches.length > 0 && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      // -1 means "nothing highlighted", so there are length + 1 positions.
      const positions = matches.length + 1
      setActive(((active + 1 + step + positions) % positions) - 1)
    }
  }

  return (
    <form className="add-city field" onSubmit={handleSubmit}>
      <label className="field-label" htmlFor="city">
        City
      </label>
      <div className="add-city-row">
        <div className="combobox">
          <span className="affix has-icon">
            <MagnifyingGlassIcon className="icon affix-start" />
            <input
              id="city"
              className="input"
              type="text"
              role="combobox"
              autoComplete="off"
              maxLength={100}
              placeholder="Chicago, Tokyo, Lagos…"
              value={query}
              readOnly={adding}
              aria-expanded={matches.length > 0}
              aria-controls="city-matches"
              aria-autocomplete="list"
              aria-activedescendant={active >= 0 ? `city-match-${active}` : undefined}
              aria-invalid={error !== null}
              aria-describedby={error ? 'city-error' : undefined}
              onChange={(event) => {
                setQuery(event.target.value)
                setOpen(true)
                setActive(-1)
                setError(null)
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={handleKeyDown}
            />
          </span>
          <div className="menu" hidden={matches.length === 0}>
            <ul id="city-matches" role="listbox" aria-label="Matching cities">
              {matches.map((place, index) => (
                <li
                  key={place.place_id}
                  id={`city-match-${index}`}
                  className={`menu-item ${index === active ? 'is-hover' : ''}`}
                  role="option"
                  aria-selected={index === active}
                  // Keep focus in the input so blur doesn't close the list first.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => void add(place)}
                >
                  <span>{place.name}</span>
                  <span className="tertiary truncate">{regionLabel(place)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <button type="submit" className="btn btn-primary" disabled={adding}>
          {adding ? 'Adding…' : 'Add city'}
        </button>
      </div>
      {error && (
        <p id="city-error" className="field-error" role="alert">
          <ExclamationCircleIcon className="icon icon-sm" />
          {error}
        </p>
      )}
    </form>
  )
}
