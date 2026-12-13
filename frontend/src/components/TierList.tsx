import type { CSSProperties } from 'react'
import type { Seat, Tier } from '../lib/api'
import { formatCount, formatUsd } from '../lib/format'
import { stockFor } from '../lib/stock'

/** A seat's state as this viewer sees it: their own held seats are told apart from everyone else's. */
type SeatState = 'available' | 'mine' | 'held' | 'sold'

const STATE_LABEL: Record<SeatState, string> = {
  available: 'available',
  mine: 'in your cart',
  held: 'in someone else’s cart',
  sold: 'booked',
}

interface Props {
  tiers: Tier[] | undefined
  loadFailed: boolean
  cartSeatIds: ReadonlySet<number>
  pendingSeatId: number | null
  /** A seat change that failed, shown in the tier it belongs to. */
  seatError: { seatId: number; message: string } | null
  locked: boolean
  onToggle: (seat: Seat, inCart: boolean) => void
  onRetry: () => void
}

export function TierList({ tiers, loadFailed, cartSeatIds, pendingSeatId, seatError, locked, onToggle, onRetry }: Props) {
  if (!tiers && loadFailed) {
    return (
      <div className="notice" role="alert">
        <p className="notice__title">We couldn’t load the seats</p>
        <p className="notice__body">The box office didn’t answer. Check your connection, then try again.</p>
        <button type="button" className="btn-quiet" onClick={onRetry}>
          Try again
        </button>
      </div>
    )
  }

  if (!tiers) {
    return (
      <ul className="stubs" aria-busy="true" aria-label="Loading seats">
        {[0, 1, 2].map((i) => (
          <li key={i} className="stub stub--skeleton" />
        ))}
      </ul>
    )
  }

  if (tiers.length === 0) {
    return (
      <div className="notice">
        <p className="notice__title">No seats on sale</p>
        <p className="notice__body">Nothing is on sale right now. Check back once tickets are released.</p>
      </div>
    )
  }

  return (
    <ul className="stubs">
      {tiers.map((tier, i) => {
        const error = seatError && tier.seats.some((s) => s.id === seatError.seatId) ? seatError.message : null
        return (
          <TierStub
            key={tier.code}
            tier={tier}
            stock={stockFor(tier.code, i)}
            cartSeatIds={cartSeatIds}
            pendingSeatId={pendingSeatId}
            error={error}
            locked={locked}
            onToggle={onToggle}
          />
        )
      })}
    </ul>
  )
}

interface StubProps {
  tier: Tier
  stock: string
  cartSeatIds: ReadonlySet<number>
  pendingSeatId: number | null
  error: string | null
  locked: boolean
  onToggle: (seat: Seat, inCart: boolean) => void
}

function TierStub({ tier, stock, cartSeatIds, pendingSeatId, error, locked, onToggle }: StubProps) {
  const soldOut = tier.seats.every((s) => s.status === 'sold')
  const rows = groupByRow(tier.seats)
  const columns = Math.max(...tier.seats.map((s) => s.number))

  return (
    <li className="stub" data-stock={stock}>
      <div className="stub__main">
        <h3 className="stub__name">{tier.name}</h3>
        <p className="stub__price">
          <span className="num">{formatUsd(tier.priceCents)}</span> <span className="stub__unit">a seat</span>
        </p>
        <p className="stub__left">
          {soldOut ? 'Sold out' : `${formatCount(tier.remaining)} of ${formatCount(tier.seats.length)} free`}
        </p>
      </div>

      <div className="stub__tear">
        <div className="seats" role="group" aria-label={`${tier.name} seats`} style={{ '--cols': columns } as CSSProperties}>
          {rows.map(([row, seats]) => (
            <div key={row} className="seats__row">
              <span className="seats__label" aria-hidden="true">
                {row}
              </span>
              {seats.map((seat) => {
                const state: SeatState = cartSeatIds.has(seat.id) ? 'mine' : seat.status
                const unavailable = state === 'held' || state === 'sold'
                return (
                  <button
                    key={seat.id}
                    type="button"
                    className="seat"
                    data-state={state}
                    aria-label={`Row ${seat.row}, seat ${seat.number}, ${STATE_LABEL[state]}`}
                    aria-pressed={state === 'mine'}
                    aria-disabled={unavailable || locked}
                    aria-busy={pendingSeatId === seat.id}
                    onClick={() => !unavailable && !locked && onToggle(seat, state === 'mine')}
                  >
                    {seat.number}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <p className="stub__note" role="status">
          {error}
        </p>
      </div>
    </li>
  )
}

function groupByRow(seats: Seat[]): [string, Seat[]][] {
  const rows = new Map<string, Seat[]>()
  for (const seat of seats) rows.set(seat.row, [...(rows.get(seat.row) ?? []), seat])
  return [...rows]
}

/** The key to the seat map, drawn with the same marks as the seats. */
export function SeatLegend() {
  return (
    <ul className="legend" aria-label="Seat key">
      {(['available', 'mine', 'held', 'sold'] as const).map((state) => (
        <li key={state} className="legend__item">
          <span className="legend__mark" data-state={state} aria-hidden="true" />
          {state === 'available' ? 'Available' : state === 'mine' ? 'Your cart' : state === 'held' ? 'In someone’s cart' : 'Booked'}
        </li>
      ))}
    </ul>
  )
}
