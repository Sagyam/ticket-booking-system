import { useEffect, useRef } from 'react'
import type { Booking, Tier } from '../lib/api'
import { formatUsd, pluralSeats } from '../lib/format'
import { stockFor } from '../lib/stock'

interface Props {
  booking: Booking
  userName: string
  tiers: Tier[]
  onDone: () => void
}

/** The booking as the server confirmed it: every seat, on its tier's stock. */
export function Confirmation({ booking, userName, tiers, onDone }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])

  const tierIndex = new Map(tiers.map((t, i) => [t.code, i]))
  const nameOf = (code: string) => tiers.find((t) => t.code === code)?.name ?? code

  return (
    <section className="confirm" aria-labelledby="confirm-title">
      <h2 id="confirm-title" ref={heading} className="confirm__title" tabIndex={-1}>
        You’re booked, {userName}.
      </h2>
      <p className="confirm__summary">
        {pluralSeats(booking.tickets.length)}, <span className="num">{formatUsd(booking.totalCents)}</span> paid.
      </p>

      <dl className="confirm__ref">
        <dt>Booking reference</dt>
        <dd className="mono">{booking.id}</dd>
      </dl>

      <ul className="issued" aria-label="Your tickets">
        {booking.tickets.map((ticket) => (
          <li key={ticket.id} className="issued__ticket" data-stock={stockFor(ticket.tier, tierIndex.get(ticket.tier) ?? 0)}>
            <span className="issued__tier">{nameOf(ticket.tier)}</span>
            <span className="issued__seat">
              Row {ticket.row}, seat {ticket.number}
            </span>
            <span className="issued__no">
              Ticket <span className="mono">{String(ticket.id).padStart(4, '0')}</span>
            </span>
          </li>
        ))}
      </ul>

      <button type="button" className="btn-quiet" onClick={onDone}>
        Book more seats
      </button>
    </section>
  )
}
