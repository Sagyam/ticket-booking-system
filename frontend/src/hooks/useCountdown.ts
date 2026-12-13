import { useEffect, useRef, useState } from 'react'

/**
 * Milliseconds left until `deadline` (a `Date.now()` timestamp), ticking a few
 * times a second. Calls `onExpire` once when it reaches zero.
 */
export function useCountdown(deadline: number | null, onExpire: () => void): number {
  const [now, setNow] = useState(() => Date.now())
  const expire = useRef(onExpire)
  useEffect(() => {
    expire.current = onExpire
  })

  useEffect(() => {
    if (deadline === null) return
    const tick = () => {
      const t = Date.now()
      setNow(t)
      if (t >= deadline) {
        clearInterval(id)
        expire.current()
      }
    }
    const id = setInterval(tick, 200)
    return () => clearInterval(id)
  }, [deadline])

  return deadline === null ? 0 : Math.max(0, deadline - now)
}
