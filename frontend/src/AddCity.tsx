import { ExclamationCircleIcon } from '@heroicons/react/16/solid'
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/20/solid'
import { useState, type FormEvent, type InputHTMLAttributes, type KeyboardEvent } from 'react'
import type { Place } from './api'
import { regionLabel } from './format'
import { useCitySearch } from './useCitySearch'

export interface AddCityProps {
  savedPlaceIds: Set<number>
  onAdd: (query: string, place?: Place) => Promise<void>
}

/** Desktop: a search field with a suggestion menu, and a button. */
export function AddCity({ savedPlaceIds, onAdd }: AddCityProps) {
  const search = useCitySearch(onAdd)
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState<number | null>(null)

  const matches = open && !search.adding ? (search.result?.places ?? []) : []
  // The form's own error, from pressing Add, says enough by itself.
  const quiet = !open || search.adding || search.error !== null
  const note = quiet ? null : search.searching ? 'Searching' : search.problem
  const active = matches.find((place) => place.placeId === activeId)

  function close() {
    setOpen(false)
    setActiveId(null)
  }

  async function add(place?: Place) {
    await search.add(place)
    close()
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') return close()
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    // null is the position where nothing is highlighted.
    const stops = [
      null,
      ...matches.map((place) => place.placeId).filter((id) => !savedPlaceIds.has(id)),
    ]
    if (stops.length === 1) return
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    const next = stops.indexOf(active?.placeId ?? null) + step
    setActiveId(stops.at(next % stops.length) ?? null)
  }

  return (
    <form
      className="w-add"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        void add(active)
      }}
    >
      <div className="field">
        <CityInput
          error={search.error}
          role="combobox"
          value={search.text}
          readOnly={search.adding}
          aria-expanded={matches.length > 0}
          aria-controls="city-matches"
          aria-autocomplete="list"
          aria-activedescendant={active ? `city-${active.placeId}` : undefined}
          onChange={(event) => {
            search.setText(event.target.value)
            setOpen(true)
            setActiveId(null)
          }}
          onFocus={() => setOpen(true)}
          onBlur={close}
          onKeyDown={handleKeyDown}
        />
        <div className="menu w-suggest" hidden={matches.length === 0 && !note}>
          {note && (
            <p className="w-suggest-note" role="status">
              {note}
            </p>
          )}
          <ul id="city-matches" role="listbox" aria-label="Matching cities">
            {matches.map((place) => {
              const saved = savedPlaceIds.has(place.placeId)
              return (
                <li
                  key={place.placeId}
                  id={`city-${place.placeId}`}
                  className={`menu-item ${place === active ? 'is-hover' : ''}`}
                  role="option"
                  aria-selected={place === active}
                  aria-disabled={saved}
                  // Keep focus in the field, so blur doesn't close the menu first.
                  onMouseDown={(event) => event.preventDefault()}
                  // Only a pointer that moves picks a match. One that was already resting where
                  // the menu opened must not change what Enter adds.
                  onMouseMove={({ movementX, movementY }) => {
                    if (movementX || movementY) setActiveId(saved ? null : place.placeId)
                  }}
                  onClick={saved ? undefined : () => void add(place)}
                >
                  <span>
                    <span className="strong">{place.name}</span>
                    <span className="tertiary truncate">{regionLabel(place)}</span>
                  </span>
                  {saved && <span className="tag">Already saved</span>}
                </li>
              )
            })}
          </ul>
        </div>
      </div>
      <button type="submit" className="btn btn-primary" disabled={search.adding}>
        <PlusIcon className="icon" />
        {search.adding ? 'Adding' : 'Add city'}
      </button>
    </form>
  )
}

type CityInputProps = InputHTMLAttributes<HTMLInputElement> & { error: string | null }

export function CityInput({ error, ...props }: CityInputProps) {
  return (
    <>
      <label className="sr-only" htmlFor="city">
        City
      </label>
      <span className="affix has-icon">
        <MagnifyingGlassIcon className="icon affix-start" />
        <input
          id="city"
          className="input"
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={100}
          placeholder="City name"
          aria-invalid={error !== null}
          aria-describedby={error ? 'city-error' : undefined}
          {...props}
        />
      </span>
      {error && (
        <p className="field-error" id="city-error" role="alert">
          <ExclamationCircleIcon className="icon icon-sm" />
          <span>{error}</span>
        </p>
      )}
    </>
  )
}
