import type { Weather } from './api'
import { percent, precipitationKind, temperature, weekday, windSpeed, type Unit } from './format'
import { WeatherIcon } from './WeatherIcon'

const LIKELY = 50

export const isLikely = (chance: number | null) => (chance ?? 0) >= LIKELY

interface Props {
  weather: Weather
  unit: Unit
}

/** Chance of rain or snow today, wind and humidity. */
export function Facts({ weather: { current, daily }, unit }: Props) {
  return (
    <dl className="w-facts">
      <div>
        <dt>Chance of {precipitationKind(daily[0]?.weatherCode ?? null)}</dt>
        <dd className="num">{percent(daily[0]?.precipitationChance ?? null)}</dd>
      </div>
      <div>
        <dt>Wind</dt>
        <dd className="num">{windSpeed(current.windSpeed, unit)}</dd>
      </div>
      <div>
        <dt>Humidity</dt>
        <dd className="num">{percent(current.humidity)}</dd>
      </div>
    </dl>
  )
}

/** The days after today, which is shown with the current weather. */
export function NextDays({ weather, unit }: Props) {
  return (
    <ol className="w-days" aria-label="Next four days">
      {weather.daily.slice(1).map((day) => (
        <li key={day.date} className="w-day">
          <span className="secondary">{weekday(day.date)}</span>
          <WeatherIcon code={day.weatherCode} />
          <span className="sr-only">{day.description}</span>
          <span className="num">
            <span className="strong">{temperature(day.high, unit)}</span>{' '}
            <span className="tertiary">{temperature(day.low, unit)}</span>
          </span>
          <span
            className={`chance num ${isLikely(day.precipitationChance) ? 'likely' : ''}`}
          >
            {percent(day.precipitationChance)}
            <span className="sr-only"> chance of {precipitationKind(day.weatherCode)}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
