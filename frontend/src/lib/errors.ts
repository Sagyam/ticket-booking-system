import { ApiError, MAX_CART_SEATS, NetworkError, type BookingRequest } from './api'

export interface FailureCopy {
  title: string
  body: string
}

/** Turns a failed checkout into what happened, whether anything was booked, and what to do next. */
export function describeCheckoutFailure(error: unknown, request: BookingRequest): FailureCopy {
  if (error instanceof NetworkError) {
    return {
      title: 'We couldn’t reach the box office',
      body: 'Check your connection and press Pay again. If the first try went through, it won’t book twice.',
    }
  }
  if (!(error instanceof ApiError)) {
    return { title: 'Something went wrong', body: 'Nothing was booked. Press Pay to try again.' }
  }

  switch (error.code) {
    case 'PAYMENT_FAILED':
      return {
        title: 'Payment declined',
        body: request.simulatePaymentFailure
          ? 'Nothing was booked or charged, and the seats went back on sale. Untick “Simulate a declined payment” to complete a booking.'
          : 'Nothing was booked or charged, and the seats went back on sale. Pick seats and try again.',
      }
    case 'NOT_IN_CART':
      return {
        title: 'Your hold ran out',
        body: 'Some seats went back on sale before you paid, so nothing was booked. Pick seats again.',
      }
    case 'HOLD_EXPIRED':
      return {
        title: 'Your hold ran out',
        body: 'Payment took too long and the seats were released. Nothing was booked; pick seats again.',
      }
    case 'BOOKING_IN_PROGRESS':
      return {
        title: 'Still processing',
        body: 'This booking hasn’t finished yet. Wait a few seconds, then press Pay again to see the result.',
      }
    case 'BOOKING_INTERRUPTED':
      return {
        title: 'That booking was interrupted',
        body: 'It never finished, so no seats were booked. Pick seats and try again.',
      }
  }

  if (error.status >= 500) {
    return {
      title: 'The box office had a problem',
      body: 'Press Pay again in a moment. If the first try went through, it won’t book twice.',
    }
  }
  return { title: 'We couldn’t book that', body: `${error.message.replace(/\.$/, '')}. Nothing was booked.` }
}

/** One line for a seat that couldn't go into the cart. `seat` is its label, e.g. "A3". */
export function describeSeatFailure(error: unknown, seat: string): string {
  if (error instanceof ApiError) {
    if (error.code === 'SEAT_TAKEN') {
      const sold = (error.details as { status?: string } | undefined)?.status === 'sold'
      return sold ? `Seat ${seat} was just booked by someone else.` : `Someone else just put seat ${seat} in their cart.`
    }
    if (error.code === 'CART_FULL') {
      return `Your cart holds up to ${MAX_CART_SEATS} seats. Remove one to add another.`
    }
  }
  if (error instanceof NetworkError) return 'We couldn’t reach the box office. Try that seat again.'
  return `Seat ${seat} couldn’t be changed. Try again.`
}
