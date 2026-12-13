import { type } from 'arktype'
import { MAX_CART_SEATS } from '../cart/cart.service.js'
import { UserId } from '../common/user-id.js'

/**
 * Body of `POST /api/bookings`: buys seats from the user's cart.
 * The seat ids are what the user saw in their cart; if any is no longer
 * there (the timer ran out), the booking is refused rather than shrunk.
 */
export const CreateBooking = type({
  '+': 'reject',
  userId: UserId,
  seatIds: type('number.integer > 0')
    .array()
    .atLeastLength(1)
    .atMostLength(MAX_CART_SEATS)
    .narrow(
      (ids, ctx) => new Set(ids).size === ids.length || ctx.reject({ message: 'Each seat may appear only once' }),
    ),
  simulatePaymentFailure: 'boolean = false',
})

export type CreateBookingDto = typeof CreateBooking.infer

/** Booking as returned by the API. */
export interface BookingView {
  id: string
  userId: string
  status: 'pending' | 'confirmed' | 'failed'
  totalCents: number
  createdAt: string
  tickets: { id: number; tier: string; row: string; number: number }[]
}
