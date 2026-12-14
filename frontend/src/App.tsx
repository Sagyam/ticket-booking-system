import { useState } from 'react'
import { Confirmation } from './components/Confirmation'
import { MobileOrderBar } from './components/MobileOrderBar'
import { OrderPanel } from './components/OrderPanel'
import { SeatLegend, TierList } from './components/TierList'
import { UserPicker } from './components/UserPicker'
import { useCart, useRefreshSeats, useTiers, useToggleSeat } from './hooks/queries'
import { useCheckout } from './hooks/useCheckout'
import { useCountdown } from './hooks/useCountdown'
import type { CartSeat, Seat } from './lib/api'
import { describeCheckoutFailure, describeSeatFailure } from './lib/errors'
import { firstName, USERS } from './lib/users'

export default function App() {
  const [userId, setUserId] = useState(USERS[0]!.id)
  const [simulateFailure, setSimulateFailure] = useState(false)
  const [cartExpired, setCartExpired] = useState(false)
  const user = USERS.find((u) => u.id === userId)!

  const tiersQuery = useTiers()
  const cartQuery = useCart(userId)
  const toggleSeat = useToggleSeat(userId)
  const checkout = useCheckout(userId)
  const refreshSeats = useRefreshSeats(userId)

  const tiers = tiersQuery.data
  const cart = cartQuery.data
  const cartSeats = cart?.seats ?? []
  const cartSeatIds = new Set(cartSeats.map((s) => s.id))
  const totalCents = cartSeats.reduce((sum, s) => sum + s.priceCents, 0)

  // The server says how long is left; count down from when that answer arrived.
  const deadline = cart && cartSeats.length > 0 ? cartQuery.dataUpdatedAt + cart.expiresInMs : null
  const msLeft = useCountdown(deadline, () => {
    if (checkout.isPending) return // checkout moved the seats onto a payment hold
    setCartExpired(true)
    void refreshSeats()
  })

  /** Any change to the order clears the last result: it described a different order. */
  const clearResults = () => {
    if (!checkout.isPending) checkout.reset()
    toggleSeat.reset()
    setCartExpired(false)
  }

  const onToggle = (seat: Seat, inCart: boolean) => {
    clearResults()
    toggleSeat.mutate({ seatId: seat.id, action: inCart ? 'remove' : 'add' })
  }

  const onRemove = (seat: CartSeat) => {
    clearResults()
    toggleSeat.mutate({ seatId: seat.id, action: 'remove' })
  }

  const pay = () =>
    checkout.submit({ userId, seatIds: cartSeats.map((s) => s.id), simulatePaymentFailure: simulateFailure })

  const seatError =
    toggleSeat.isError && toggleSeat.variables
      ? {
          seatId: toggleSeat.variables.seatId,
          message: describeSeatFailure(toggleSeat.error, seatLabel(tiers, toggleSeat.variables.seatId)),
        }
      : null
  const failure =
    checkout.isError && checkout.variables ? describeCheckoutFailure(checkout.error, checkout.variables) : null

  return (
    <>
      <header className="topbar">
        <div className="container topbar__inner">
          <p className="wordmark">Box office</p>
          <div className="topbar__actions">
            <UserPicker
              value={userId}
              disabled={checkout.isPending}
              onChange={(id) => {
                clearResults()
                setUserId(id)
              }}
            />
            <a className="btn-quiet" href="/docs/">
              API docs
            </a>
          </div>
        </div>
      </header>

      <main className="container">
        <div className="masthead">
          <h1 className="masthead__title">Pick your place in the room.</h1>
          <p className="masthead__lede">Choose up to four seats, then pay before the hold runs out.</p>
        </div>

        <div className="layout">
          <section aria-labelledby="seats-title" className="layout__main">
            <h2 id="seats-title" className="visually-hidden">
              Seats
            </h2>
            <SeatLegend />
            <TierList
              tiers={tiers}
              loadFailed={tiersQuery.isError}
              cartSeatIds={cartSeatIds}
              pendingSeatId={toggleSeat.isPending ? toggleSeat.variables.seatId : null}
              seatError={seatError}
              locked={checkout.isPending}
              onToggle={onToggle}
              onRetry={() => void tiersQuery.refetch()}
            />
          </section>

          <aside id="order" className="layout__side">
            {checkout.isSuccess ? (
              <Confirmation
                booking={checkout.data}
                userName={firstName(user)}
                tiers={tiers ?? []}
                onDone={checkout.reset}
              />
            ) : (
              <OrderPanel
                userName={user.name}
                seats={cartSeats}
                msLeft={msLeft}
                holdMs={cart?.holdMs ?? 10_000}
                expired={cartExpired}
                simulateFailure={simulateFailure}
                submitting={checkout.isPending}
                failure={failure}
                onRemove={onRemove}
                onSimulateChange={(v) => {
                  clearResults()
                  setSimulateFailure(v)
                }}
                onSubmit={pay}
              />
            )}
          </aside>
        </div>
      </main>

      <footer className="footer">
        <p className="container">
          Prices in US dollars. This is a demo checkout: no real payment is taken. <a href="/docs/">API reference</a>
        </p>
      </footer>

      {!checkout.isSuccess && (
        <MobileOrderBar seatCount={cartSeats.length} totalCents={totalCents} msLeft={msLeft} targetId="order" />
      )}
    </>
  )
}

/** "A3" for a seat id, from the seat map. */
function seatLabel(tiers: { seats: Seat[] }[] | undefined, seatId: number): string {
  const seat = tiers?.flatMap((t) => t.seats).find((s) => s.id === seatId)
  return seat ? `${seat.row}${seat.number}` : `#${seatId}`
}
