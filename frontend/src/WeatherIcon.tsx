type Kind = 'clear' | 'partly' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'

function kindOf(code: number | null): Kind {
  if (code === null) return 'cloud'
  if (code <= 1) return 'clear'
  if (code === 2) return 'partly'
  if (code === 3) return 'cloud'
  if (code <= 48) return 'fog'
  if (code >= 95) return 'storm'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  return 'rain'
}

// Sun, moon and cloud are Heroicons 24 outline (MIT). Heroicons has no rain, snow,
// fog or storm, so those are drawn here in the same style.
const SUN =
  'M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z'
const MOON =
  'M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z'
const CLOUD =
  'M2.25 15a4.5 4.5 0 0 0 4.5 4.5H18a3.75 3.75 0 0 0 1.332-7.257 3 3 0 0 0-3.758-3.848 5.25 5.25 0 0 0-10.233 2.33A4.502 4.502 0 0 0 2.25 15Z'

const DETAIL = {
  rain: 'M8.25 18.5l-1 2.75M12.5 18.5l-1 2.75M16.75 18.5l-1 2.75',
  snow: 'M7.5 19v.01M12 19v.01M16.5 19v.01M9.75 21.75v.01M14.25 21.75v.01',
  storm: 'M12.75 12.75l-2.25 4h3l-2.25 4.5',
}

/** Decorative: the description is always shown next to it. */
export function WeatherIcon({ code, isDay = true }: { code: number | null; isDay?: boolean }) {
  const kind = kindOf(code)
  return (
    <svg
      className="icon icon-lg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 'clear' && <path d={isDay ? SUN : MOON} />}
      {kind === 'cloud' && <path d={CLOUD} />}
      {kind === 'partly' && (
        <>
          <path d={CLOUD} transform="translate(-.75 3.5) scale(.9)" />
          <path d="M14.5 7.25a3.5 3.5 0 1 1 5.25 4M17.25 1.75v1M22.75 7.75h-1M21.1 3.9l-.7.7M13.4 3.9l.7.7" />
        </>
      )}
      {kind === 'fog' && <path d="M4 6.75h12M7.5 10.25h12.5M4 13.75h12.5M8 17.25h9" />}
      {(kind === 'rain' || kind === 'snow' || kind === 'storm') && (
        <>
          <path d={CLOUD} transform="translate(0 -4)" />
          <path d={DETAIL[kind]} />
        </>
      )}
    </svg>
  )
}
