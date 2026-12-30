import { ArrowPathIcon, CloudIcon, PlusIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { ExclamationTriangleIcon, MapPinIcon } from '@heroicons/react/24/outline'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AddCity } from './AddCity'
import { CityCard } from './CityCard'
import { CityRow } from './CityRow'
import { ErrorBoundary } from './ErrorBoundary'
import { updatedTime, type Unit } from './format'
import { PhoneAddCity } from './PhoneAddCity'
import { useCities, type Spotlight, type Toast } from './useCities'

const TOAST_MS = 10_000
const SPOTLIGHT_MS = 2_000
const UNIT_KEY = 'weather-unit'
const PHONE = window.matchMedia('(max-width: 639.98px)')

const usePhone = () =>
  useSyncExternalStore(
    (onChange) => {
      PHONE.addEventListener('change', onChange)
      return () => PHONE.removeEventListener('change', onChange)
    },
    () => PHONE.matches,
  )

/** The user's last choice, or the usual unit for their language settings. */
function initialUnit(): Unit {
  try {
    const saved = localStorage.getItem(UNIT_KEY)
    if (saved === 'C' || saved === 'F') return saved
  } catch {
    // The browser blocks storage.
  }
  return navigator.language.endsWith('-US') ? 'F' : 'C'
}

/** The phone's add screen. It is a history entry, so the back gesture closes it. */
function useAddScreen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const close = () => setOpen(false)
    window.addEventListener('popstate', close)
    return () => window.removeEventListener('popstate', close)
  }, [])
  return {
    open,
    show: () => {
      history.pushState(null, '')
      setOpen(true)
    },
    close: () => history.back(),
  }
}

/** Scrolls to a city that was just added or brought back, and highlights it for a moment. */
function useSpotlight(spotlight: Spotlight | null, visible: boolean, onDone: () => void) {
  useEffect(() => {
    if (!spotlight || !visible) return
    const city = document.getElementById(`place-${spotlight.placeId}`)
    if (!city) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    city.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
    // The control that was used is gone. Someone still typing in the search field stays there.
    if (document.activeElement === document.body) city.focus({ preventScroll: true })
    city.classList.add('is-new')
    const timer = setTimeout(onDone, SPOTLIGHT_MS)
    return () => {
      clearTimeout(timer)
      city.classList.remove('is-new')
    }
  }, [spotlight, visible, onDone])
}

export default function App() {
  const app = useCities()
  const phone = usePhone()
  const addScreen = useAddScreen()
  const [unit, setUnit] = useState<Unit>(initialUnit)

  const adding = phone && addScreen.open
  useSpotlight(app.spotlight, !adding, app.clearSpotlight)

  function changeUnit(next: Unit) {
    setUnit(next)
    try {
      localStorage.setItem(UNIT_KEY, next)
    } catch {
      // The browser blocks storage. The choice lasts until the page is reloaded.
    }
  }

  const { own, featured, loading } = app
  const hasCities = own.length + featured.length > 0
  const savedPlaceIds = new Set([...own, ...featured].map((city) => city.place.placeId))
  let status = ''
  if (loading) status = 'Getting weather'
  else if (hasCities && app.updatedAt) status = `Updated ${updatedTime(app.updatedAt, app.now)}`

  const toast = app.toast && (
    <ToastMessage toast={app.toast} onUndo={app.undoRemove} onDismiss={app.dismissToast} />
  )

  if (adding) {
    return (
      <>
        <PhoneAddCity savedPlaceIds={savedPlaceIds} onAdd={app.add} onClose={addScreen.close} />
        {toast && <div className="w-phone">{toast}</div>}
      </>
    )
  }

  const addForm = <AddCity savedPlaceIds={savedPlaceIds} onAdd={app.add} />
  const addButton = (
    <button type="button" className="btn btn-primary btn-lg btn-block" onClick={addScreen.show}>
      <PlusIcon className="icon" />
      Add city
    </button>
  )

  const listError = app.featuredFailed && (
    <Message
      icon={<ExclamationTriangleIcon className="icon icon-lg" />}
      warning
      text="The featured cities didn’t load. Try again in a moment."
    >
      <button type="button" className="btn btn-primary" onClick={() => void app.loadFeatured()}>
        <ArrowPathIcon className="icon" />
        Try again
      </button>
    </Message>
  )

  // The visitor's own cities come first. Empty lists are left out.
  const lists = [
    { title: 'Your cities', cities: own },
    { title: 'Featured cities', cities: featured },
  ].filter((list) => list.cities.length > 0)

  let content: ReactNode = null
  if (app.ready && !hasCities && !listError) {
    content = (
      <Message
        icon={<MapPinIcon className="icon icon-lg" />}
        text="Add a city to see its weather now and for the next few days."
      >
        {phone ? addButton : addForm}
      </Message>
    )
  } else if (app.ready) {
    content = (
      <>
        {lists.map(({ title, cities }, index) => (
          <section key={title} className="w-list" aria-label={title}>
            <div className={phone ? 'w-sheet-head' : 'w-head'}>
              <div className="view-title">
                <h2 className="title">{title}</h2>
                {!phone && <span className="tertiary num">{cities.length}</span>}
              </div>
              {index === 0 && (phone ? <span className="tertiary num">{status}</span> : addForm)}
            </div>
            <div className={phone ? undefined : 'w-grid'}>
              {cities.map(({ place, weather }) => {
                const View = phone ? CityRow : CityCard
                const props = {
                  place,
                  unit,
                  now: app.now,
                  onRetry: () => app.retry(place),
                  onRemove: app.remover(place),
                }
                const unreadable = { loading: weather.loading, failed: true, unreadable: true }
                return (
                  <ErrorBoundary
                    key={place.placeId}
                    data={weather.data}
                    fallback={<View {...props} weather={unreadable} />}
                  >
                    <View {...props} weather={weather} />
                  </ErrorBoundary>
                )
              })}
            </div>
          </section>
        ))}
        {listError}
        {!hasCities && (phone ? addButton : <div className="w-head">{addForm}</div>)}
        <Credit />
      </>
    )
  }

  return (
    <div className={`w-page ${phone ? 'w-phone' : ''}`}>
      <header className="topbar w-bar">
        <span className="brand">
          <span className="brand-mark">
            <CloudIcon className="icon" />
          </span>
          <h1 className="title">Weather</h1>
        </span>
        <div className="topbar-end">
          {!phone && <span className="tertiary num">{status}</span>}
          <div className="w-units" role="group" aria-label="Temperature unit">
            <button
              type="button"
              aria-pressed={unit === 'F'}
              aria-label="Fahrenheit"
              onClick={() => changeUnit('F')}
            >
              °F
            </button>
            <button
              type="button"
              aria-pressed={unit === 'C'}
              aria-label="Celsius"
              onClick={() => changeUnit('C')}
            >
              °C
            </button>
          </div>
          {hasCities && (
            <button
              type="button"
              className={phone ? 'btn btn-tertiary btn-icon' : 'btn btn-secondary'}
              aria-label={loading ? 'Refreshing' : 'Refresh'}
              aria-busy={loading}
              onClick={loading ? undefined : app.refresh}
            >
              {loading ? <Spinner /> : <ArrowPathIcon className="icon" />}
              {!phone && (loading ? 'Refreshing' : 'Refresh')}
            </button>
          )}
        </div>
      </header>

      <main className={phone ? `w-sheet ${hasCities ? '' : 'is-empty'}` : 'w-main'}>
        {content}
      </main>
      {phone && hasCities && <div className="w-foot">{addButton}</div>}
      {toast}
    </div>
  )
}

/** For an error outside the cities, which has nothing else to show. */
export const BrokenPage = () => (
  <main className="w-page">
    <Message
      icon={<ExclamationTriangleIcon className="icon icon-lg" />}
      warning
      text="Something went wrong on this page. Your cities are still saved."
    >
      <button type="button" className="btn btn-primary" onClick={() => location.reload()}>
        <ArrowPathIcon className="icon" />
        Reload
      </button>
    </Message>
  </main>
)

interface MessageProps {
  icon: ReactNode
  text: string
  warning?: boolean
  children: ReactNode
}

function Message({ icon, text, warning = false, children }: MessageProps) {
  return (
    <div className="empty" role={warning ? 'alert' : undefined}>
      <span className={`icon-shape ${warning ? 'w-warn' : ''}`}>{icon}</span>
      <p>{text}</p>
      {children}
    </div>
  )
}

interface ToastProps {
  toast: Toast
  onUndo: (removed: NonNullable<Toast['removed']>) => void
  onDismiss: () => void
}

/** Goes away by itself, but not while someone points at it or has the focus in it. */
function ToastMessage({ toast, onUndo, onDismiss }: ToastProps) {
  const { message, removed, focusUndo } = toast
  const [pointed, setPointed] = useState(false)
  const [focused, setFocused] = useState(false)
  const undoButton = useRef<HTMLButtonElement>(null)
  const held = pointed || focused

  useEffect(() => {
    if (held) return
    const timer = setTimeout(onDismiss, TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast, held, onDismiss])

  useEffect(() => {
    if (focusUndo) undoButton.current?.focus()
  }, [toast, focusUndo])

  return (
    <div className="w-toast">
      <div
        className="toast"
        role="status"
        onPointerEnter={(event) => setPointed(event.pointerType === 'mouse')}
        onPointerLeave={() => setPointed(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        <span>{message}</span>
        {removed && (
          <button
            ref={undoButton}
            type="button"
            className="toast-action"
            onClick={() => onUndo(removed)}
          >
            Undo
          </button>
        )}
        <button type="button" className="dismiss" aria-label="Dismiss" onClick={onDismiss}>
          <XMarkIcon className="icon" />
        </button>
      </div>
    </div>
  )
}

const Spinner = () => (
  <svg
    className="spinner"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M14 8a6 6 0 1 1-6-6" />
  </svg>
)

/** Open-Meteo's license asks for a visible credit. */
const Credit = () => (
  <p className="w-credit tertiary detail">
    Weather data by{' '}
    <a className="link" href="https://open-meteo.com/">
      Open-Meteo.com
    </a>
    . New data every 15 minutes.
  </p>
)
