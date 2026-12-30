import { useEffect, useState } from 'react'
import { searchCities, type Place } from './api'
import { errorMessage } from './format'

const SEARCH_DELAY_MS = 250

interface Result {
  query: string
  places: Place[]
  error?: string
}

/** The search text, its matches, and adding one. Used by both layouts. */
export function useCitySearch(onAdd: (query: string, placeId?: number) => Promise<void>) {
  const [text, setText] = useState('')
  // A result remembers its query, so matches for older text are never offered.
  const [result, setResult] = useState<Result>({ query: '', places: [] })
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const query = text.trim()

  useEffect(() => {
    if (query.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        setResult({ query, places: await searchCities(query, controller.signal) })
      } catch (e) {
        if (!controller.signal.aborted) {
          setResult({ query, places: [], error: errorMessage(e) })
        }
      }
    }, SEARCH_DELAY_MS)
    return () => {
      clearTimeout(timer)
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
      await onAdd(query, place?.placeId)
      setText('')
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setAdding(false)
    }
  }

  return {
    query,
    text,
    setText: (value: string) => {
      setText(value)
      setError(null)
    },
    /** Undefined until the search for the current text has answered. */
    result: result.query === query && query ? result : undefined,
    adding,
    error,
    add,
  }
}
