/** A seat as `GET /api/tiers` shows it to everyone. */
export interface Seat {
  id: number
  row: string
  number: number
  /** `held` means it is in someone's cart; the API doesn't say whose. */
  status: 'available' | 'held' | 'sold'
}

/** A ticket tier with its seats and live availability. */
export interface Tier {
  code: string
  name: string
  priceCents: number
  remaining: number
  seats: Seat[]
}

export interface CartSeat {
  id: number
  tier: string
  tierName: string
  row: string
  number: number
  priceCents: number
}

/** A user's cart: seats held for them until `expiresAt`. */
export interface Cart {
  userId: string
  expiresAt: string | null
  /** Time left by the server's clock when the response was sent. */
  expiresInMs: number
  /** How long a fresh cart holds its seats. */
  holdMs: number
  seats: CartSeat[]
}

/** A booking as `POST /api/bookings` returns it. */
export interface Booking {
  id: string
  userId: string
  status: 'pending' | 'confirmed' | 'failed'
  totalCents: number
  createdAt: string
  tickets: { id: number; tier: string; row: string; number: number }[]
}

/** Body of `POST /api/bookings`: the seats from the cart to buy. */
export interface BookingRequest {
  userId: string
  seatIds: number[]
  simulatePaymentFailure: boolean
}

/** Mirrors the backend's cart cap (`MAX_CART_SEATS`). */
export const MAX_CART_SEATS = 4

/** The server answered with an error body (`{ statusCode, error, message, details? }`). */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

/** The request never got an answer (offline, server down, connection dropped). */
export class NetworkError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, init)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new NetworkError('Could not reach the server')
  }
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const err = (body ?? {}) as { error?: string; message?: string; details?: unknown }
    throw new ApiError(res.status, err.error ?? `HTTP_${res.status}`, err.message ?? res.statusText, err.details)
  }
  return body as T
}

export function fetchTiers(signal?: AbortSignal): Promise<Tier[]> {
  return request<Tier[]>('/tiers', { signal })
}

const cartPath = (userId: string) => `/carts/${encodeURIComponent(userId)}`

export function fetchCart(userId: string, signal?: AbortSignal): Promise<Cart> {
  return request<Cart>(cartPath(userId), { signal })
}

/** Holds a seat in the user's cart. 409 `SEAT_TAKEN` if someone else has it, 409 `CART_FULL` at the cap. */
export function addSeat(userId: string, seatId: number): Promise<Cart> {
  return request<Cart>(`${cartPath(userId)}/seats/${seatId}`, { method: 'PUT' })
}

export function removeSeat(userId: string, seatId: number): Promise<Cart> {
  return request<Cart>(`${cartPath(userId)}/seats/${seatId}`, { method: 'DELETE' })
}

/**
 * Buys seats from the cart. The same `idempotencyKey` always maps to the same
 * booking on the server, so a retry after a lost response can never book twice.
 */
export function createBooking(idempotencyKey: string, body: BookingRequest): Promise<Booking> {
  return request<Booking>('/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(body),
  })
}
