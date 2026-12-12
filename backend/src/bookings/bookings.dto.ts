import { type } from 'arktype'

/** Max tickets of one tier in a single booking. */
export const MAX_PER_TIER = 4

const BookingItem = type({
  '+': 'reject',
  tier: type('string.trim').to('1 <= string <= 32'),
  quantity: `1 <= number.integer <= ${MAX_PER_TIER}`,
})

/** Body of `POST /api/bookings`. Tier codes are checked against the DB in the service. */
export const CreateBooking = type({
  '+': 'reject',
  userId: type('string.trim').to('1 <= string <= 64'),
  items: BookingItem.array()
    .atLeastLength(1)
    .narrow(
      (items, ctx) =>
        new Set(items.map((i) => i.tier)).size === items.length ||
        ctx.reject({ message: 'Each tier may appear only once' }),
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
  tickets: { id: number; tier: string }[]
}
