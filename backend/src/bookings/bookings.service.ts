/**
 * Checkout, and why a seat can never be sold twice.
 *
 * Every ticket is one seat and one row. A seat only reaches checkout from the
 * buyer's own cart (see cart.service.ts for how a seat gets into exactly one
 * cart). Checkout then runs in three steps:
 *
 * 1. Reserve (short transaction)
 *    - Insert the booking with its `idempotency_key`, unique per user, and the
 *      `seat_ids` the key is spent on. A retry with the same key hits the
 *      constraint and gets the original booking instead of a second one; a retry
 *      that asks for different seats is refused rather than replayed. A
 *      concurrent retry blocks on the unique index until the first transaction
 *      commits or rolls back.
 *    - Move the seats from cart to checkout in one conditional UPDATE: only rows
 *      still held by this user, still in the cart and not expired match. They
 *      get this booking's id and a fresh payment deadline, so the cart timer
 *      can't run out mid-payment. If any requested seat didn't match (its cart
 *      timer ran out, or it was released and someone else took it), the whole
 *      transaction rolls back: no partial bookings.
 *
 * 2. Charge (no transaction, no locks held): the slow external call cannot
 *    block anyone. The seats stay held by this booking while it runs.
 *
 * 3. Confirm or release (short transaction)
 *    - Success: `held` -> `sold`, but only rows still owned by this booking. If
 *      the payment deadline passed and someone else took a seat, the row count
 *      won't match, so the booking fails instead of selling a seat twice.
 *    - Failure: this booking's seats -> `available`, booking -> `failed`.
 *
 * An expired hold counts as available everywhere, so a server that dies
 * mid-payment strands nothing: the seats free themselves at the deadline.
 * The booking is left `pending`, and a retry tells the two cases apart by its
 * holds: with a live hold the payment may still land (409 `BOOKING_IN_PROGRESS`),
 * without one nothing can finish it (409 `BOOKING_INTERRUPTED`).
 */
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import type pg from 'pg'
import { ApiException } from '../common/api.exception.js'
import { PG_POOL } from '../database/database.module.js'
import { transaction } from '../database/transaction.js'
import { PaymentService } from '../payments/payment.service.js'
import type { BookingView, CreateBookingDto } from './bookings.dto.js'

/** How long seats stay held once checkout starts, to cover the payment call. */
export const PAYMENT_HOLD = '1 minute'

interface BookingRow {
  id: string
  user_id: string
  seat_ids: number[]
  status: BookingView['status']
  total_cents: number
  created_at: Date
}

type Reservation =
  | { kind: 'new'; bookingId: string; totalCents: number }
  | { kind: 'existing'; booking: BookingRow }

/** Thrown inside the confirm transaction when some holds were lost. */
class HoldLostError extends Error {}

@Injectable()
export class BookingsService {
  constructor(
    @Inject(PG_POOL) private readonly db: pg.Pool,
    private readonly payments: PaymentService,
  ) {}

  /**
   * Buys every requested seat from the user's cart, or none.
   * @param idempotencyKey Client key; a repeat of the same request returns the original booking.
   * @throws {ApiException} 400 unknown seat; 402 payment declined;
   *   409 seats no longer in the cart, hold expired, same key still in progress,
   *   or same key on a booking that never finished; 422 key reused for a different request.
   */
  async create(idempotencyKey: string, dto: CreateBookingDto): Promise<BookingView> {
    // Seat order is not part of the request, so compare and store them sorted.
    const seatIds = dto.seatIds.toSorted((a, b) => a - b)
    const reservation = await this.reserve(idempotencyKey, dto.userId, seatIds)
    if (reservation.kind === 'existing') {
      return this.replay(reservation.booking, seatIds)
    }

    const { bookingId, totalCents } = reservation
    // Deliberately outside any transaction; if this throws, the holds simply expire.
    const paid = await this.payments.charge({
      bookingId,
      amountCents: totalCents,
      simulateFailure: dto.simulatePaymentFailure,
    })
    if (!paid) {
      await this.release(bookingId)
      throw new ApiException(HttpStatus.PAYMENT_REQUIRED, 'PAYMENT_FAILED', 'Payment was declined; no seats were booked', {
        bookingId,
      })
    }

    await this.confirm(bookingId, seatIds.length)
    return this.findView(bookingId)
  }

  /** Step 1: insert the booking and move the seats from cart to checkout, or roll back. */
  private reserve(idempotencyKey: string, userId: string, seatIds: number[]): Promise<Reservation> {
    return transaction(this.db, async (client) => {
      // Total comes from server-side prices only, in integer cents.
      const { rows: seats } = await client.query<{ id: string; price_cents: number }>(
        `SELECT k.id, t.price_cents
         FROM tickets k JOIN tiers t ON t.code = k.tier_code
         WHERE k.id = ANY($1)`,
        [seatIds],
      )
      if (seats.length !== seatIds.length) {
        const known = new Set(seats.map((s) => Number(s.id)))
        throw new ApiException(HttpStatus.BAD_REQUEST, 'UNKNOWN_SEAT', 'Unknown seat', {
          seatIds: seatIds.filter((id) => !known.has(id)),
        })
      }
      const totalCents = seats.reduce((sum, s) => sum + s.price_cents, 0)

      // Idempotency: a key this user already spent inserts nothing and we return the original.
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO bookings (user_id, idempotency_key, seat_ids, total_cents)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT ON CONSTRAINT bookings_one_key_per_user DO NOTHING
         RETURNING id`,
        [userId, idempotencyKey, seatIds, totalCents],
      )
      const bookingId = inserted.rows[0]?.id
      if (!bookingId) {
        const { rows } = await client.query<BookingRow>(
          `SELECT id, user_id, seat_ids, status, total_cents, created_at
           FROM bookings WHERE user_id = $1 AND idempotency_key = $2`,
          [userId, idempotencyKey],
        )
        return { kind: 'existing', booking: rows[0]! }
      }

      // Cart -> checkout. Matches only seats this user still holds in an unexpired cart;
      // the row locks this takes make a concurrent claim on the same seat wait and then miss.
      const { rows: moved } = await client.query<{ id: string }>(
        `UPDATE tickets
         SET booking_id = $1, held_until = now() + $4::interval
         WHERE id = ANY($2)
           AND status = 'held'
           AND held_by = $3
           AND booking_id IS NULL
           AND held_until > now()
         RETURNING id`,
        [bookingId, seatIds, userId, PAYMENT_HOLD],
      )
      if (moved.length !== seatIds.length) {
        // Throwing rolls back the booking row too, so the key can be retried.
        const held = new Set(moved.map((m) => Number(m.id)))
        throw new ApiException(HttpStatus.CONFLICT, 'NOT_IN_CART', 'Some seats are no longer in your cart', {
          seatIds: seatIds.filter((id) => !held.has(id)),
        })
      }

      return { kind: 'new', bookingId, totalCents }
    })
  }

  /** Step 3a: held -> sold, only for rows this booking still owns. */
  private async confirm(bookingId: string, seatCount: number) {
    try {
      await transaction(this.db, async (client) => {
        const { rowCount } = await client.query(
          `UPDATE tickets SET status = 'sold', held_by = NULL, held_until = NULL
           WHERE booking_id = $1 AND status = 'held'`,
          [bookingId],
        )
        // A hold expired and was taken by someone else: never sell it twice.
        if (rowCount !== seatCount) throw new HoldLostError()
        await client.query(`UPDATE bookings SET status = 'confirmed' WHERE id = $1`, [bookingId])
      })
    } catch (err) {
      if (!(err instanceof HoldLostError)) throw err
      await this.release(bookingId)
      // A real provider would be refunded here.
      throw new ApiException(HttpStatus.CONFLICT, 'HOLD_EXPIRED', 'Your reservation expired before payment completed', {
        bookingId,
      })
    }
  }

  /** Step 3b: put this booking's seats back on sale and mark it failed. */
  private async release(bookingId: string) {
    await transaction(this.db, async (client) => {
      await client.query(
        `UPDATE tickets SET status = 'available', held_by = NULL, booking_id = NULL, held_until = NULL
         WHERE booking_id = $1 AND status = 'held'`,
        [bookingId],
      )
      await client.query(`UPDATE bookings SET status = 'failed' WHERE id = $1`, [bookingId])
    })
  }

  /** Answers a repeated idempotency key with the original outcome, if it was spent on these seats. */
  private async replay(booking: BookingRow, seatIds: number[]): Promise<BookingView> {
    const sameRequest = booking.seat_ids.length === seatIds.length && booking.seat_ids.every((id, i) => id === seatIds[i])
    if (!sameRequest) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different request',
      )
    }
    switch (booking.status) {
      case 'confirmed':
        return this.findView(booking.id)
      case 'failed':
        throw new ApiException(HttpStatus.PAYMENT_REQUIRED, 'PAYMENT_FAILED', 'This booking failed; no seats were booked', {
          bookingId: booking.id,
        })
      case 'pending':
        // The hold is the authority, not the process: with a live hold the
        // payment may still land, without one nothing can finish this booking.
        if (await this.hasLiveHolds(booking.id)) {
          throw new ApiException(HttpStatus.CONFLICT, 'BOOKING_IN_PROGRESS', 'This booking is still being processed', {
            bookingId: booking.id,
          })
        }
        throw new ApiException(
          HttpStatus.CONFLICT,
          'BOOKING_INTERRUPTED',
          'This booking never finished; no seats were booked',
          { bookingId: booking.id },
        )
    }
  }

  /** Whether any seat is still held for this booking, i.e. its payment can still complete. */
  private async hasLiveHolds(bookingId: string): Promise<boolean> {
    const { rows } = await this.db.query<{ live: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM tickets
         WHERE booking_id = $1 AND status = 'held' AND held_until > now()
       ) AS live`,
      [bookingId],
    )
    return rows[0]!.live
  }

  /** Loads a booking with its seats. */
  private async findView(bookingId: string): Promise<BookingView> {
    const [{ rows: bookings }, { rows: tickets }] = await Promise.all([
      this.db.query<BookingRow>(
        'SELECT id, user_id, seat_ids, status, total_cents, created_at FROM bookings WHERE id = $1',
        [bookingId],
      ),
      this.db.query<{ id: string; tier_code: string; seat_row: string; seat_number: number }>(
        'SELECT id, tier_code, seat_row, seat_number FROM tickets WHERE booking_id = $1 ORDER BY id',
        [bookingId],
      ),
    ])
    const b = bookings[0]!
    return {
      id: b.id,
      userId: b.user_id,
      status: b.status,
      totalCents: b.total_cents,
      createdAt: b.created_at.toISOString(),
      tickets: tickets.map((t) => ({ id: Number(t.id), tier: t.tier_code, row: t.seat_row, number: t.seat_number })),
    }
  }
}
