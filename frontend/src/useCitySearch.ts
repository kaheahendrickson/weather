import { useEffect, useState } from 'react'
import { searchCities, type Place } from './api'
import { errorMessage } from './format'

const SEARCH_DELAY_MS = 250
// Most searches answer sooner, and a message that only flashes by is noise.
const SLOW_SEARCH_MS = 700

interface Result {
  query: string
  places: Place[]
  error?: string
}

/** The search text, its matches, and adding one. Used by both layouts. */
export function useCitySearch(onAdd: (query: string, place?: Place) => Promise<void>) {
  const [text, setText] = useState('')
  // A result remembers its query, so matches for older text are never offered.
  const [result, setResult] = useState<Result>({ query: '', places: [] })
  const [slow, setSlow] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const query = text.trim()

  useEffect(() => {
    setSlow(false)
    if (query.length < 2) return
    const slowTimer = setTimeout(() => setSlow(true), SLOW_SEARCH_MS)
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        setResult({ query, places: await searchCities(query, controller.signal) })
      } catch (e) {
        if (!controller.signal.aborted) {
          setResult({ query, places: [], error: errorMessage(e) })
        }
      } finally {
        clearTimeout(slowTimer)
      }
    }, SEARCH_DELAY_MS)
    return () => {
      clearTimeout(timer)
      clearTimeout(slowTimer)
      controller.abort()
    }
  }, [query])

  /** Adds the given match, or the top match for the text. Resolves to whether it worked. */
  async function add(place?: Place): Promise<boolean> {
    if (adding) return false
    if (!query) {
      setError('Enter a city name.')
      return false
    }
    setAdding(true)
    setError(null)
    try {
      await onAdd(query, place)
      setText('')
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setAdding(false)
    }
  }

  const current = result.query === query && query ? result : undefined
  // Two letters often match nothing yet, so that isn't worth a message.
  const noMatch =
    query.length > 2 && current?.places.length === 0
      ? `No city matches “${query}”. Check the spelling.`
      : null

  return {
    text,
    setText: (value: string) => {
      setText(value)
      setError(null)
    },
    /** Undefined until the search for the current text has answered. */
    result: current,
    /** The search is taking long enough to say so. */
    searching: slow && !current && query.length >= 2,
    /** Why there are no matches to show. */
    problem: current?.error ?? noMatch,
    adding,
    error,
    add,
  }
}
