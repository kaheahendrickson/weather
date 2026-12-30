import { ArrowLeftIcon, PlusIcon } from '@heroicons/react/20/solid'
import type { Place } from './api'
import { CityInput, type AddCityProps } from './AddCity'
import { regionLabel } from './format'
import { useCitySearch } from './useCitySearch'

/** Phone: adding a city has its own screen. */
export function PhoneAddCity({
  savedPlaceIds,
  onAdd,
  onClose,
}: AddCityProps & { onClose: () => void }) {
  const search = useCitySearch(onAdd)
  const { query, result } = search

  // There is no Add button here, so a search that finds nothing has to say so itself.
  const noMatch =
    query.length > 2 && result?.places.length === 0
      ? `No city matches “${query}”. Check the spelling.`
      : null

  async function add(place?: Place) {
    if (await search.add(place)) onClose()
  }

  return (
    <div className="w-page w-phone">
      <header className="topbar w-bar back">
        <button
          type="button"
          className="btn btn-tertiary btn-icon"
          aria-label="Back to saved cities"
          onClick={onClose}
        >
          <ArrowLeftIcon className="icon" />
        </button>
        <h1 className="title">Add a city</h1>
      </header>
      <main className="w-sheet">
        <form
          className="w-search"
          onSubmit={(event) => {
            event.preventDefault()
            void add()
          }}
        >
          <div className="field">
            <CityInput
              error={search.error ?? result?.error ?? noMatch}
              autoFocus
              value={search.text}
              readOnly={search.adding}
              onChange={(event) => search.setText(event.target.value)}
            />
          </div>
          <ul className="list" aria-label="Matching cities">
            {result?.places.map((place) => {
              const saved = savedPlaceIds.has(place.placeId)
              return (
                <li key={place.placeId}>
                  <button
                    type="button"
                    className="list-row"
                    disabled={saved || search.adding}
                    onClick={() => void add(place)}
                  >
                    <span className="cell-stack">
                      <span className={saved ? 'strong secondary' : 'strong'}>{place.name}</span>
                      <span className="tertiary">{regionLabel(place)}</span>
                    </span>
                    {saved ? (
                      <span className="tag">Already saved</span>
                    ) : (
                      <PlusIcon className="icon" />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </form>
      </main>
    </div>
  )
}
