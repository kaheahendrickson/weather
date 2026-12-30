import { useEffect, useState } from 'react'

const MINUTE = 60_000

/** The current time, updated each minute and when the page is looked at again. */
export function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const update = () => {
      if (document.visibilityState === 'visible') setNow(Date.now())
    }
    // On the minute, so the clocks on the page change when a real one does.
    let timer = setTimeout(function tick() {
      update()
      timer = setTimeout(tick, MINUTE - (Date.now() % MINUTE))
    }, MINUTE - (Date.now() % MINUTE))
    document.addEventListener('visibilitychange', update)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return now
}
