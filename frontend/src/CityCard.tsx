import { ExclamationTriangleIcon as SmallWarningIcon } from '@heroicons/react/16/solid'
import { ArrowPathIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import type { MouseEvent } from 'react'
import type { Weather } from './api'
import { cityNow, cityTime, regionLabel, temperature, type Unit } from './format'
import type { City } from './useCities'
import { Facts, NextDays } from './WeatherDetails'
import { WeatherTile } from './WeatherIcon'

export interface CityProps extends City {
  unit: Unit
  now: number
  onRetry: () => void
  /** Left out when this visitor can't remove the city. */
  onRemove?: (byKeyboard: boolean) => void
}

/** A click from the keyboard has no click count. */
export const byKeyboard = (event: MouseEvent) => event.detail === 0

/** Desktop: one card per city. */
export function CityCard({ place, weather, unit, now, onRetry, onRemove }: CityProps) {
  const { data, failed, loading, retried, unreadable } = weather
  const problem = failed && !data
  let explanation = 'The weather service didn’t answer. The city is still saved.'
  if (retried) explanation = 'The weather service still isn’t answering. Try again in a minute.'
  if (unreadable) {
    explanation = 'The weather arrived, but this page can’t read it. Try again in a minute.'
  }
  return (
    <article
      id={`place-${place.placeId}`}
      tabIndex={-1}
      className={`card w-card ${problem ? 'has-problem' : ''}`}
      aria-busy={loading}
    >
      <div className="w-card-head">
        <div className="cell-stack">
          <h3 className="title-group">{place.name}</h3>
          <span className="tertiary">{regionLabel(place)}</span>
          {data && !failed && (
            <span className="tertiary detail num">
              {cityTime(cityNow(now, data))}
            </span>
          )}
          {data && failed && (
            <span className="w-stale detail" role="status">
              <SmallWarningIcon className="icon icon-sm" />
              <span>
                {retried ? 'Still no answer' : 'Couldn’t refresh'}. From{' '}
                {cityTime(data.current.time)}.
              </span>
              <button type="button" className="link" onClick={onRetry} disabled={loading}>
                {loading ? 'Trying' : 'Try again'}
              </button>
            </span>
          )}
        </div>
        {onRemove && (
          <button
            type="button"
            className="btn btn-tertiary btn-sm btn-icon"
            aria-label={`Remove ${place.name}`}
            onClick={(event) => onRemove(byKeyboard(event))}
          >
            <XMarkIcon className="icon" />
          </button>
        )}
      </div>

      {data && <Forecast weather={data} unit={unit} />}
      {!data && !failed && <Placeholder name={place.name} />}
      {problem && (
        <div className="w-problem" role="status">
          <span className="icon-shape w-warn">
            <ExclamationTriangleIcon className="icon icon-lg" />
          </span>
          <div className="cell-stack">
            <p className="strong">No weather for {place.name} yet</p>
            <p className="secondary">
              {explanation}
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onRetry} disabled={loading}>
            <ArrowPathIcon className="icon" />
            {loading ? 'Trying' : 'Try again'}
          </button>
        </div>
      )}
    </article>
  )
}

function Forecast({ weather, unit }: { weather: Weather; unit: Unit }) {
  const { current, daily } = weather
  return (
    <>
      <div className="w-now">
        <WeatherTile code={current.weatherCode} isDay={current.isDay} />
        <span className="w-temp num">{temperature(current.temperature, unit)}</span>
        <div className="cell-stack">
          <span className="strong">{current.description}</span>
          <span className="secondary num">
            Feels like {temperature(current.feelsLike, unit)}
          </span>
          <span className="secondary num">
            High {temperature(daily[0]?.high ?? null, unit)}, low{' '}
            {temperature(daily[0]?.low ?? null, unit)}
          </span>
        </div>
      </div>
      <Facts weather={weather} unit={unit} />
      <NextDays weather={weather} unit={unit} />
    </>
  )
}

/** Matches the shape of Forecast, so nothing jumps when the weather arrives. */
function Placeholder({ name }: { name: string }) {
  return (
    <>
      <span className="sr-only" role="status">
        Getting weather for {name}
      </span>
      <div className="w-now">
        <span className="ghost" style={{ width: 'var(--icon-shape)', height: 'var(--icon-shape)' }} />
        <span className="ghost" style={{ width: '4.5rem', height: '3rem' }} />
        <div className="w-ghosts">
          <span className="ghost" style={{ width: '70%' }} />
          <span className="ghost" style={{ width: '85%' }} />
        </div>
      </div>
      <div className="w-facts">
        {[0, 1, 2].map((fact) => (
          <div key={fact} className="w-ghosts">
            <span className="ghost" style={{ width: '70%' }} />
            <span className="ghost" style={{ width: '45%' }} />
          </div>
        ))}
      </div>
      <div className="w-days">
        {[0, 1, 2, 3].map((day) => (
          <div key={day} className="w-day w-ghosts">
            <span className="ghost" style={{ width: '2rem' }} />
            <span className="ghost ghost-lg" style={{ width: '1.5rem' }} />
            <span className="ghost" style={{ width: '3rem' }} />
            <span className="ghost" style={{ width: '1.5rem' }} />
          </div>
        ))}
      </div>
    </>
  )
}
