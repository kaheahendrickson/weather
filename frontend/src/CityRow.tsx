import { ArrowPathIcon, ChevronDownIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import { byKeyboard, type CityProps } from './CityCard'
import { cityNow, cityTime, percent, regionLabel, shortRegion, temperature } from './format'
import { Facts, isLikely, NextDays } from './WeatherDetails'
import { WeatherIcon } from './WeatherIcon'

/** Phone: one row per city, which opens in place for the details. */
export function CityRow(props: CityProps) {
  return (
    <div id={`place-${props.place.placeId}`} tabIndex={-1} className="w-place">
      <Row {...props} />
    </div>
  )
}

function Row({ place, weather, unit, now, onRetry, onRemove }: CityProps) {
  const { data, failed, loading, retried, unreadable } = weather

  if (!data) {
    let explanation = 'No weather yet. The service didn’t answer.'
    if (retried) explanation = 'Still no answer. Try again in a minute.'
    if (unreadable) explanation = 'This page can’t read its weather. Try again in a minute.'
    return failed ? (
      <div className="w-row w-row-line has-problem" role="status">
        <ExclamationTriangleIcon className="icon icon-lg w-warn" />
        <span className="cell-stack">
          <span className="title-group">{place.name}</span>
          <span className="tertiary truncate">{shortRegion(place)}</span>
          <span className="secondary">
            {explanation}
          </span>
        </span>
        <button type="button" className="btn btn-secondary" onClick={onRetry} disabled={loading}>
          {loading ? 'Trying' : 'Try again'}
        </button>
        {onRemove && (
          <button
            type="button"
            className="btn btn-tertiary btn-icon"
            aria-label={`Remove ${place.name}`}
            onClick={(event) => onRemove(byKeyboard(event))}
          >
            <XMarkIcon className="icon" />
          </button>
        )}
      </div>
    ) : (
      <Placeholder name={place.name} />
    )
  }

  const { current, daily } = data
  const today = daily[0]
  const chance = today?.precipitationChance ?? null
  return (
    <details className="w-row">
      <summary>
        <WeatherIcon code={current.weatherCode} isDay={current.isDay} />
        <span className="cell-stack">
          <span className="title-group truncate">{place.name}</span>
          {failed ? (
            <span className="w-warn-text truncate">
              {retried ? 'Still no answer' : 'Couldn’t refresh'}
            </span>
          ) : (
            <span className="secondary num truncate">
              {current.description}, feels like {temperature(current.feelsLike, unit)}
            </span>
          )}
          <span className="tertiary num truncate">
            {failed
              ? `From ${cityTime(current.time)}`
              : cityTime(cityNow(now, data))}
            {shortRegion(place) && `, ${shortRegion(place)}`}
          </span>
        </span>
        <span className="cell-stack w-row-temp num">
          <span>{temperature(current.temperature, unit)}</span>
          <span className="secondary">
            <span className="sr-only">High </span>
            {temperature(today?.high ?? null, unit)}{' '}
            <span className="tertiary">
              <span className="sr-only">low </span>
              {temperature(today?.low ?? null, unit)}
            </span>
          </span>
          <span className={`tertiary ${isLikely(chance) ? 'strong' : ''}`}>
            {percent(chance)} {today?.precipitationKind ?? 'rain'}
          </span>
        </span>
        <ChevronDownIcon className="icon chev" />
      </summary>
      <div className="w-row-open">
        <span className="tertiary">{regionLabel(place)}</span>
        {failed && (
          <button type="button" className="btn btn-secondary btn-lg" onClick={onRetry} disabled={loading}>
            <ArrowPathIcon className="icon" />
            {loading ? 'Trying' : 'Try again'}
          </button>
        )}
        <Facts weather={data} unit={unit} />
        <NextDays weather={data} unit={unit} />
        {onRemove && (
          <button
            type="button"
            className="btn btn-tertiary btn-destructive btn-lg"
            onClick={(event) => onRemove(byKeyboard(event))}
          >
            <TrashIcon className="icon" />
            Remove {place.name}
          </button>
        )}
      </div>
    </details>
  )
}

function Placeholder({ name }: { name: string }) {
  return (
    <div className="w-row w-row-line" aria-busy="true">
      <span className="ghost ghost-lg" />
      <span className="w-ghosts">
        <span className="title-group">{name}</span>
        <span className="ghost" style={{ width: '75%' }} />
        <span className="ghost" style={{ width: '45%' }} />
      </span>
      <span className="w-ghosts end">
        <span className="ghost" style={{ width: '3rem', height: '1.75rem' }} />
        <span className="ghost" style={{ width: '3.5rem' }} />
        <span className="ghost" style={{ width: '2.5rem' }} />
      </span>
    </div>
  )
}
