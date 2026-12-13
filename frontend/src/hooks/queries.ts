import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addSeat, fetchCart, fetchTiers, removeSeat, type Cart } from '../lib/api'

export const queryKeys = {
  tiers: ['tiers'] as const,
  cart: (userId: string) => ['cart', userId] as const,
}

/**
 * Every seat and its state. Polled every two seconds so seats other people
 * put in (or drop from) their carts show up while you're looking.
 */
export function useTiers() {
  return useQuery({
    queryKey: queryKeys.tiers,
    queryFn: ({ signal }) => fetchTiers(signal),
    refetchInterval: 2_000,
  })
}

export function useCart(userId: string) {
  return useQuery({
    queryKey: queryKeys.cart(userId),
    queryFn: ({ signal }) => fetchCart(userId, signal),
  })
}

export type SeatAction = { seatId: number; action: 'add' | 'remove' }

/** Puts a seat in the cart or takes it out. The server's answer replaces the cached cart. */
export function useToggleSeat(userId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ seatId, action }: SeatAction) =>
      action === 'add' ? addSeat(userId, seatId) : removeSeat(userId, seatId),
    onSuccess: (cart: Cart) => queryClient.setQueryData(queryKeys.cart(userId), cart),
    // Win or lose, the seat map changed: refresh it now rather than at the next poll.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.tiers }),
  })
}

/** Refreshes the seat map and the user's cart, e.g. when the cart timer runs out. */
export function useRefreshSeats(userId: string) {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.tiers }),
      queryClient.invalidateQueries({ queryKey: queryKeys.cart(userId) }),
    ])
}
