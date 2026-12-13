import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { ApiError, createBooking, NetworkError, type BookingRequest } from '../lib/api'
import { uuid } from '../lib/uuid'
import { queryKeys } from './queries'

/** True when we can't know whether the server booked anything, so a retry must reuse the key. */
function isOutcomeUnknown(error: unknown): boolean {
  if (error instanceof NetworkError) return true
  if (error instanceof ApiError) return error.status >= 500 || error.code === 'BOOKING_IN_PROGRESS'
  return true
}

/**
 * Pays for the cart with one idempotency key per checkout attempt.
 *
 * - A new key is minted for each new order (different user, seats or flag).
 * - After an unknown outcome (network drop, 5xx, still processing), pressing
 *   Pay again for the same order resends the *same* key, so the server returns
 *   the original booking instead of creating a second one.
 * - After a definite answer (booked, declined, seats gone) the key is dropped
 *   and the next attempt starts fresh.
 */
export function useCheckout(userId: string) {
  const queryClient = useQueryClient()
  const attempt = useRef<{ key: string; fingerprint: string } | null>(null)
  const inFlight = useRef(false)

  const mutation = useMutation({
    mutationFn: (request: BookingRequest) => {
      const fingerprint = JSON.stringify({ ...request, seatIds: request.seatIds.toSorted((a, b) => a - b) })
      if (attempt.current?.fingerprint !== fingerprint) {
        attempt.current = { key: uuid(), fingerprint }
      }
      return createBooking(attempt.current.key, request)
    },
    onSuccess: () => {
      attempt.current = null
    },
    onError: (error) => {
      if (!isOutcomeUnknown(error)) attempt.current = null
    },
    // Booked or not, seats changed hands: refresh the map and the cart.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tiers }),
        queryClient.invalidateQueries({ queryKey: queryKeys.cart(userId) }),
      ]),
  })

  /** Starts a checkout unless one is already running (guards double clicks that beat the re-render). */
  const submit = (request: BookingRequest) => {
    if (inFlight.current) return
    inFlight.current = true
    mutation.mutate(request, {
      onSettled: () => {
        inFlight.current = false
      },
    })
  }

  return { ...mutation, submit }
}
