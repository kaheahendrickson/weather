type Kind = 'clear' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'

export const isSnow = (code: number | null) =>
  code !== null && ((code >= 71 && code <= 77) || code === 85 || code === 86)

function kindOf(code: number | null): Kind {
  if (code === null || code === 3) return 'cloud'
  if (code <= 1) return 'clear'
  if (code === 2) return 'partly'
  if (code <= 48) return 'fog'
  if (code >= 95) return 'storm'
  return isSnow(code) ? 'snow' : 'rain'
}

// Sun, moon and cloud are Heroicons 24 outline (MIT). The rest is drawn to match.
const SUN =
  'M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z'
const MOON =
  'M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z'
const CLOUD =
  'M2.25 15a4.5 4.5 0 0 0 4.5 4.5H18a3.75 3.75 0 0 0 1.332-7.257 3 3 0 0 0-3.758-3.848 5.25 5.25 0 0 0-10.233 2.33A4.502 4.502 0 0 0 2.25 15Z'

interface Props {
  code: number | null
  isDay?: boolean
}

/** Decorative: the description is always in the text next to it. */
export function WeatherIcon({ code, isDay = true }: Props) {
  const kind = kindOf(code)
  const wet = kind === 'rain' || kind === 'snow' || kind === 'storm'
  return (
    <svg className="icon icon-lg wi" viewBox="0 0 24 24" aria-hidden="true">
      {kind === 'clear' && <path className={isDay ? 's' : 'n'} d={isDay ? SUN : MOON} />}
      {kind === 'partly' && (
        <>
          {isDay ? (
            <path
              className="s"
              d="M5.2 9.6A3.5 3.5 0 1 1 11.2 6.6M8 1.5v1M2.9 3.2l.7.7M1 8h1M13.1 3.2l-.7.7"
            />
          ) : (
            <path className="n" d="M4.6 10.4A4.6 4.6 0 0 1 6.2 1.8a4.6 4.6 0 0 0 4.9 5" />
          )}
          <path transform="translate(3.5 4.5) scale(.82)" strokeWidth="1.83" d={CLOUD} />
        </>
      )}
      {kind === 'cloud' && <path d={CLOUD} />}
      {kind === 'fog' && <path d="M4 6.75h12M7.5 10.25H20M4 13.75h12.5M8 17.25h9" />}
      {wet && <path transform="translate(0 -4)" d={CLOUD} />}
      {kind === 'rain' && <path className="r" d="M8 18.5l-1 3M12.5 18.5l-1 3M17 18.5l-1 3" />}
      {kind === 'snow' && (
        <path
          className="r"
          strokeWidth="2"
          d="M7 19h.01M12 19h.01M17 19h.01M9.5 22h.01M14.5 22h.01"
        />
      )}
      {kind === 'storm' && <path className="s" d="M13 17l-2.5 3H13l-2 3" />}
    </svg>
  )
}

/** The same icon on a tinted tile, for the current weather on a card. */
export function WeatherTile({ code, isDay = true }: Props) {
  const kind = kindOf(code)
  let tint = ''
  if (kind === 'clear' || kind === 'partly') tint = isDay ? 'sun' : 'night'
  if (kind === 'rain' || kind === 'snow' || kind === 'storm') tint = 'rain'
  return (
    <span className={`icon-shape w-shape ${tint}`}>
      <WeatherIcon code={code} isDay={isDay} />
    </span>
  )
}
