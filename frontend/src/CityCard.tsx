import type { SavedLocation, Weather } from './api'
import { localTime, percent, regionLabel, temperature, weekday, windSpeed, type Unit } from './format'
import { Notice } from './Notice'
import { WeatherIcon } from './WeatherIcon'

export interface WeatherState {
  loading: boolean
  /** Kept while refreshing and after a failed refresh, so the card never blanks. */
  data?: Weather
  error?: string
}

interface Props {
  location: SavedLocation
  weather: WeatherState
  unit: Unit
  removing: boolean
  onRetry: () => void
  onRemove: () => void
}

export function CityCard({ location, weather, unit, removing, onRetry, onRemove }: Props) {
  const { data, error, loading } = weather
  return (
    <article className="card city" aria-busy={loading}>
      <header className="card-head">
        <div>
          <h2 className="title">{location.name}</h2>
          <p className="tertiary">{regionLabel(location)}</p>
        </div>
        <button
          type="button"
          className="btn btn-tertiary btn-sm btn-destructive"
          onClick={onRemove}
          disabled={removing}
          aria-label={`Remove ${location.name}`}
        >
          {removing ? 'Removing…' : 'Remove'}
        </button>
      </header>

      {error && (
        <Notice
          tone={data ? 'warning' : 'danger'}
          title={data ? 'This weather is out of date' : 'No weather to show'}
          message={error}
          onRetry={onRetry}
          retrying={loading}
        />
      )}
      {!data && !error && <Placeholder name={location.name} />}
      {data && <Details data={data} unit={unit} />}
    </article>
  )
}

function Details({ data: { current, daily }, unit }: { data: Weather; unit: Unit }) {
  return (
    <>
      <div className="current">
        <span className="icon-shape">
          <WeatherIcon code={current.weather_code} isDay={current.is_day} />
        </span>
        <p className="temperature">{temperature(current.temperature, unit)}</p>
        <div>
          <p className="strong">{current.description}</p>
          <p className="secondary">Feels like {temperature(current.feels_like, unit)}</p>
        </div>
      </div>

      <table className="forecast">
        <thead className="sr-only">
          <tr>
            <th>Day</th>
            <th>Conditions</th>
            <th>High</th>
            <th>Low</th>
          </tr>
        </thead>
        <tbody>
          {daily.map((day, index) => (
            <tr key={day.date}>
              <th scope="row">{index === 0 ? 'Today' : weekday(day.date)}</th>
              <td>
                <div className="day">
                  <WeatherIcon code={day.weather_code} />
                  <div>
                    <p>{day.description}</p>
                    {day.precipitation_chance !== null && (
                      <p className="tertiary detail">
                        {percent(day.precipitation_chance)} precipitation
                      </p>
                    )}
                  </div>
                </div>
              </td>
              <td className="num strong" title="High">
                {temperature(day.high, unit)}
              </td>
              <td className="num tertiary" title="Low">
                {temperature(day.low, unit)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="tertiary detail">
        Wind {windSpeed(current.wind_speed, unit)}, humidity {percent(current.humidity)}. As of{' '}
        {localTime(current.time)} local time.
      </p>
    </>
  )
}

/** Matches the shape of Details, so nothing jumps when the weather arrives. */
function Placeholder({ name }: { name: string }) {
  return (
    <div className="placeholder" role="status">
      <span className="sr-only">Loading weather for {name}</span>
      <span className="ghost ghost-current" />
      {[0, 1, 2, 3, 4].map((row) => (
        <span key={row} className="ghost ghost-lg" />
      ))}
    </div>
  )
}
