/**
 * Carts, and how two people are kept from holding the same seat.
 *
 * A cart is not a table: it is the set of seats whose row says
 * `status = 'held'`, `held_by = <user>`, `booking_id IS NULL`, with a
 * `held_until` still in the future.
 *
 * Adding a seat is one conditional UPDATE:
 *
 *   UPDATE tickets SET status = 'held', held_by = <user>, ...
 *   WHERE id = <seat> AND (status = 'available' OR <its hold has expired>)
 *
 * If two users click the same seat at the same moment, both UPDATEs target the
 * same row. Postgres lets the first take the row lock; the second waits, then
 * re-checks its WHERE clause against the row the first one committed. By then
 * the seat is held and unexpired, so the second UPDATE matches nothing and
 * changes zero rows: exactly one user gets the seat, the other gets a 409.
 * No read-then-write gap exists for a race to slip through.
 *
 * Hoarding is limited two ways: every seat in a cart shares one deadline, set
 * when the first seat goes in and never extended by adding more, and a cart
 * holds at most MAX_CART_SEATS seats. A per-user advisory lock serialises one
 * user's own cart changes, so two quick clicks can't both pass the cap check.
 */
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import type pg from 'pg'
import { ApiException } from '../common/api.exception.js'
import { PG_POOL } from '../database/database.module.js'
import { transaction } from '../database/transaction.js'

/** Most seats one cart may hold at once. */
export const MAX_CART_SEATS = 4

/** How long a cart keeps its seats. Short by default so the demo shows seats coming back. */
export const CART_HOLD_SECONDS = Number(process.env.CART_HOLD_SECONDS ?? 10)

export interface CartSeat {
  id: number
  tier: string
  tierName: string
  row: string
  number: number
  priceCents: number
}

export interface CartView {
  userId: string
  /** When every seat in the cart goes back on sale; `null` for an empty cart. */
  expiresAt: string | null
  /** Milliseconds left by the server's clock, so clients needn't trust their own. */
  expiresInMs: number
  /** How long a fresh cart holds its seats. */
  holdMs: number
  seats: CartSeat[]
}

type Db = pg.Pool | pg.PoolClient

/** SQL predicate: row `k` is in the cart of the user bound to `param`, right now. */
const inCart = (param: string) =>
  `k.held_by = ${param} AND k.status = 'held' AND k.booking_id IS NULL AND k.held_until > now()`

@Injectable()
export class CartService {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  get(userId: string): Promise<CartView> {
    return this.load(this.pool, userId)
  }

  /**
   * Puts a seat in the user's cart. Adding a seat already in the cart is a no-op.
   * @throws {ApiException} 404 unknown seat; 409 seat taken or cart full.
   */
  add(userId: string, seatId: number): Promise<CartView> {
    return transaction(this.pool, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`cart:${userId}`])

      const cart = await this.load(client, userId)
      if (cart.seats.some((s) => s.id === seatId)) return cart
      if (cart.seats.length >= MAX_CART_SEATS) {
        throw new ApiException(HttpStatus.CONFLICT, 'CART_FULL', `A cart holds at most ${MAX_CART_SEATS} seats`, {
          max: MAX_CART_SEATS,
        })
      }

      // The atomic claim (see the top of this file). A non-empty cart lends the
      // new seat its existing deadline; an empty one starts a fresh timer.
      const { rowCount } = await client.query(
        `UPDATE tickets
         SET status = 'held',
             held_by = $2,
             booking_id = NULL,
             held_until = COALESCE(
               (SELECT min(k.held_until) FROM tickets k WHERE ${inCart('$2')}),
               now() + make_interval(secs => $3)
             )
         WHERE id = $1
           AND (status = 'available' OR (status = 'held' AND held_until <= now()))`,
        [seatId, userId, CART_HOLD_SECONDS],
      )
      if (rowCount === 0) {
        const { rows } = await client.query<{ status: 'held' | 'sold' }>('SELECT status FROM tickets WHERE id = $1', [seatId])
        if (!rows[0]) throw new ApiException(HttpStatus.NOT_FOUND, 'SEAT_NOT_FOUND', 'No such seat', { seatId })
        throw new ApiException(HttpStatus.CONFLICT, 'SEAT_TAKEN', 'Someone else has this seat', {
          seatId,
          status: rows[0].status,
        })
      }

      return this.load(client, userId)
    })
  }

  /** Takes a seat out of the user's cart and puts it back on sale. Removing a seat not in the cart is a no-op. */
  async remove(userId: string, seatId: number): Promise<CartView> {
    await this.pool.query(
      `UPDATE tickets SET status = 'available', held_by = NULL, held_until = NULL
       WHERE id = $2 AND held_by = $1 AND status = 'held' AND booking_id IS NULL`,
      [userId, seatId],
    )
    return this.load(this.pool, userId)
  }

  private async load(db: Db, userId: string): Promise<CartView> {
    const { rows } = await db.query<CartSeat & { heldUntil: Date; msLeft: number }>(
      `SELECT k.id::int AS id,
              k.tier_code AS tier,
              t.name AS "tierName",
              k.seat_row AS row,
              k.seat_number AS number,
              t.price_cents AS "priceCents",
              k.held_until AS "heldUntil",
              greatest(0, extract(epoch FROM k.held_until - now()) * 1000)::int AS "msLeft"
       FROM tickets k
       JOIN tiers t ON t.code = k.tier_code
       WHERE ${inCart('$1')}
       ORDER BY t.price_cents DESC, k.seat_row, k.seat_number`,
      [userId],
    )
    const first = rows[0]
    return {
      userId,
      expiresAt: first ? first.heldUntil.toISOString() : null,
      expiresInMs: first ? first.msLeft : 0,
      holdMs: CART_HOLD_SECONDS * 1000,
      seats: rows.map(({ heldUntil: _, msLeft: __, ...seat }) => seat),
    }
  }
}
