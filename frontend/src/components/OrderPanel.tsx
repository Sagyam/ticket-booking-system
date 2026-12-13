import type { CSSProperties, FormEvent } from 'react'
import type { CartSeat } from '../lib/api'
import type { FailureCopy } from '../lib/errors'
import { formatUsd, secondsLeft } from '../lib/format'
import { AlertIcon, CloseIcon } from './icons'

interface Props {
  userName: string
  seats: CartSeat[]
  msLeft: number
  holdMs: number
  /** The cart ran out before checkout; cleared by the next seat change. */
  expired: boolean
  simulateFailure: boolean
  submitting: boolean
  failure: FailureCopy | null
  onRemove: (seat: CartSeat) => void
  onSimulateChange: (value: boolean) => void
  onSubmit: () => void
}

export function OrderPanel({
  userName,
  seats,
  msLeft,
  holdMs,
  expired,
  simulateFailure,
  submitting,
  failure,
  onRemove,
  onSimulateChange,
  onSubmit,
}: Props) {
  const empty = seats.length === 0
  const totalCents = seats.reduce((sum, s) => sum + s.priceCents, 0)
  // aria-disabled keeps the button focusable while busy, so focus isn't dropped mid-request.
  const blocked = empty || submitting

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!blocked) onSubmit()
  }

  return (
    <form className="order" onSubmit={handleSubmit} aria-labelledby="order-title" noValidate>
      <div className="order__head">
        <h2 id="order-title" className="order__title" tabIndex={-1}>
          Your cart
        </h2>
        <p className="order__who">Booking as {userName}</p>
      </div>

      {!empty && <HoldTimer msLeft={msLeft} holdMs={holdMs} paying={submitting} />}

      {empty ? (
        <p className="order__empty" role="status">
          {expired
            ? 'Time ran out and your seats went back on sale. Pick them again to keep going.'
            : `No seats yet. Pick seats on the map; they’re held for you for ${secondsLeft(holdMs)} seconds.`}
        </p>
      ) : (
        <ul className="order__lines">
          {seats.map((seat) => (
            <li key={seat.id} className="order__line">
              <span className="order__seat">
                <span>{seat.tierName}</span>
                <span className="order__where">
                  Row {seat.row}, seat {seat.number}
                </span>
              </span>
              <span className="num">{formatUsd(seat.priceCents)}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${seat.tierName} row ${seat.row} seat ${seat.number}`}
                aria-disabled={submitting}
                onClick={() => !submitting && onRemove(seat)}
              >
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="order__total">
        <span>Total</span>
        <span className="order__amount num">{formatUsd(totalCents)}</span>
      </div>

      <label className="check">
        <input
          type="checkbox"
          checked={simulateFailure}
          disabled={submitting}
          onChange={(e) => onSimulateChange(e.target.checked)}
          aria-describedby="simulate-help"
        />
        <span className="check__text">
          Simulate a declined payment
          <span id="simulate-help" className="check__help">
            For testing. The payment fails and nothing is booked.
          </span>
        </span>
      </label>

      {failure && (
        <div className="order__alert" role="alert">
          <AlertIcon />
          <div>
            <p className="order__alert-title">{failure.title}</p>
            <p className="order__alert-body">{failure.body}</p>
          </div>
        </div>
      )}

      <button
        type="submit"
        className="btn-pay"
        aria-disabled={blocked}
        aria-busy={submitting}
        aria-describedby={empty ? 'pay-help' : undefined}
      >
        {submitting ? (
          <>
            <span className="spinner keep-motion" aria-hidden="true" />
            Booking…
          </>
        ) : empty ? (
          'Pay'
        ) : (
          `Pay ${formatUsd(totalCents)}`
        )}
      </button>
      {empty && (
        <p id="pay-help" className="order__help">
          Add at least one seat to pay.
        </p>
      )}
    </form>
  )
}

/** Time left on the hold, as a number and a bar that runs down. */
function HoldTimer({ msLeft, holdMs, paying }: { msLeft: number; holdMs: number; paying: boolean }) {
  const fraction = Math.min(1, msLeft / holdMs)
  const seconds = secondsLeft(msLeft)
  return (
    <div className="timer" data-low={!paying && seconds <= 3}>
      <p className="timer__text">
        {paying ? 'Seats held while payment runs' : `Seats held for ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`}
      </p>
      <div className="timer__track" aria-hidden="true">
        <div className="timer__bar" style={{ '--left': paying ? 1 : fraction } as CSSProperties} />
      </div>
    </div>
  )
}
