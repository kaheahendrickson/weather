import { ArrowPathIcon, CloudIcon, PlusIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { ExclamationTriangleIcon, MapPinIcon } from '@heroicons/react/24/outline'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AddCity } from './AddCity'
import { CityCard } from './CityCard'
import { CityRow } from './CityRow'
import { clockTime, type Unit } from './format'
import { PhoneAddCity } from './PhoneAddCity'
import { useCities, type City, type Toast } from './useCities'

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
  const saved = localStorage.getItem(UNIT_KEY)
  if (saved === 'C' || saved === 'F') return saved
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

export default function App() {
  const app = useCities()
  const phone = usePhone()
  const addScreen = useAddScreen()
  const [unit, setUnit] = useState<Unit>(initialUnit)

  function changeUnit(next: Unit) {
    setUnit(next)
    localStorage.setItem(UNIT_KEY, next)
  }

  const { cities, loading } = app
  const hasCities = cities !== null && cities.length > 0
  const savedPlaceIds = new Set(cities?.map((city) => city.location.placeId))
  let status = ''
  if (loading) status = 'Getting weather'
  else if (hasCities && app.updatedAt) status = `Updated ${clockTime(app.updatedAt)}`

  if (phone && addScreen.open) {
    return (
      <PhoneAddCity savedPlaceIds={savedPlaceIds} onAdd={app.add} onClose={addScreen.close} />
    )
  }

  const cityProps = ({ location, weather }: City) => ({
    location,
    weather,
    unit,
    onRetry: () => void app.loadWeather(location.id),
    onRemove: () => void app.remove(location),
  })

  const addForm = <AddCity savedPlaceIds={savedPlaceIds} onAdd={app.add} />
  const addButton = (
    <button type="button" className="btn btn-primary btn-lg btn-block" onClick={addScreen.show}>
      <PlusIcon className="icon" />
      Add city
    </button>
  )

  let content: ReactNode = null
  if (app.listFailed) {
    content = (
      <Message
        icon={<ExclamationTriangleIcon className="icon icon-lg" />}
        warning
        text="Your saved cities didn’t load. They’re still saved, so try again in a moment."
      >
        <button type="button" className="btn btn-primary" onClick={() => void app.loadList()}>
          <ArrowPathIcon className="icon" />
          Try again
        </button>
      </Message>
    )
  } else if (cities && !hasCities) {
    content = (
      <Message
        icon={<MapPinIcon className="icon icon-lg" />}
        text="Add a city to see its weather now and for the next few days."
      >
        {phone ? addButton : addForm}
      </Message>
    )
  } else if (cities) {
    content = phone ? (
      <>
        <div className="w-sheet-head">
          <h1 className="title">Saved cities</h1>
          <span className="tertiary num">{status}</span>
        </div>
        {cities.map((city) => (
          <CityRow key={city.location.id} {...cityProps(city)} />
        ))}
        <Credit />
      </>
    ) : (
      <>
        <div className="w-head">
          <div className="view-title">
            <h1 className="title">Saved cities</h1>
            <span className="tertiary num">{cities.length}</span>
          </div>
          {addForm}
        </div>
        <div className="w-grid">
          {cities.map((city) => (
            <CityCard key={city.location.id} {...cityProps(city)} />
          ))}
        </div>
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
          <span className="title">Weather</span>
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
      {app.toast && <ToastMessage toast={app.toast} onDismiss={app.dismissToast} />}
    </div>
  )
}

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

function ToastMessage({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  return (
    <div className="w-toast">
      <div className="toast" role="status">
        <span>{toast.message}</span>
        {toast.undo && (
          <button type="button" className="toast-action" onClick={toast.undo}>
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
  </p>
)
