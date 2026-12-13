import pg from 'pg'
import { afterAll, beforeEach, inject } from 'vitest'
import { resetDatabase } from '../src/database/setup.js'

export const baseUrl = inject('baseUrl')
export const holdMs = inject('holdMs')

/** Direct database access, for asserting on what was actually stored. */
export const db = new pg.Pool({ connectionString: inject('databaseUrl') })

beforeEach(() => resetDatabase(db))
afterAll(() => db.end())

/** Seat ids from db/seed.sql. */
export const SEATS = { vip1: 1, vip2: 2, frontRow1: 6 } as const

export interface ApiResponse<T = any> {
  status: number
  body: T
}

async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, body: (await res.json()) as T } satisfies ApiResponse<T>
}

export const holdSeat = (userId: string, seatId: number) => call('PUT', `/carts/${userId}/seats/${seatId}`)

export const book = (
  idempotencyKey: string,
  body: { userId: string; seatIds: number[]; simulatePaymentFailure?: boolean },
) => call('POST', '/bookings', body, { 'idempotency-key': idempotencyKey })

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits out a cart's hold, with a margin for clock granularity. */
export const waitForCartExpiry = () => sleep(holdMs + 250)

export async function seatRow(seatId: number) {
  const { rows } = await db.query<{ status: string; held_by: string | null; booking_id: string | null }>(
    'SELECT status, held_by, booking_id FROM tickets WHERE id = $1',
    [seatId],
  )
  return rows[0]!
}
