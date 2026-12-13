import { useEffect, useState } from 'react'
import { formatUsd, pluralSeats, secondsLeft } from '../lib/format'

interface Props {
  seatCount: number
  totalCents: number
  msLeft: number
  targetId: string
}

/**
 * On narrow screens the cart sits below the seat map. This bar keeps the
 * total and the hold timer in view, jumps to the cart, and hides once the
 * cart is on screen.
 */
export function MobileOrderBar({ seatCount, totalCents, msLeft, targetId }: Props) {
  const [targetVisible, setTargetVisible] = useState(false)

  useEffect(() => {
    const target = document.getElementById(targetId)
    if (!target) return
    const observer = new IntersectionObserver(([entry]) => setTargetVisible(entry!.isIntersecting), {
      rootMargin: '0px 0px -25% 0px',
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [targetId])

  if (seatCount === 0 || targetVisible) return null

  const goToCart = () => {
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    document.getElementById('order-title')?.focus({ preventScroll: true })
  }

  return (
    <div className="mobilebar">
      <p className="mobilebar__sum">
        <span>
          {pluralSeats(seatCount)}, held {secondsLeft(msLeft)}s
        </span>
        <span className="mobilebar__total num">{formatUsd(totalCents)}</span>
      </p>
      <button type="button" className="btn-quiet" onClick={goToCart}>
        Go to cart
      </button>
    </div>
  )
}
