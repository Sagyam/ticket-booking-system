/**
 * Booking flow and how double-booking is prevented.
 *
 * Every ticket is its own row, so "selling a ticket" means flipping one row's
 * status. A booking runs in three steps:
 *
 * 1. Reserve (short transaction)
 *    - Insert the booking with its `idempotency_key` (UNIQUE). A retry with the
 *      same key hits the constraint and gets the original booking instead of a
 *      second one. A concurrent retry blocks on the unique index until the first
 *      transaction commits or rolls back.
 *    - Per tier: `SELECT ... LIMIT n FOR UPDATE SKIP LOCKED`, then mark those rows
 *      `held` with this booking's id and a `held_until` deadline. Row locks
 *      guarantee two transactions can never pick the same ticket; `SKIP LOCKED`
 *      makes concurrent buyers take *different* rows instead of queueing.
 *    - If any tier comes up short, the whole transaction rolls back: no partial
 *      orders, no leftover holds, no booking row (the key can be retried).
 *
 * 2. Charge (no transaction, no locks held): the slow external call cannot
 *    block other buyers. Holds keep the tickets out of everyone else's reach.
 *
 * 3. Confirm or release (short transaction)
 *    - Success: `held` → `sold`, but only rows still owned by this booking. If a
 *      hold expired and another buyer took the ticket, the row count won't match,
 *      so the booking fails instead of selling a ticket twice.
 *    - Failure: this booking's holds → `available`, booking → `failed`.
 *
 * Expired holds (e.g. the server died mid-payment) count as available, so they
 * are reclaimed by the next reservation without a cleanup job.
 */
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import type pg from 'pg'
import { ApiException } from '../common/api.exception.js'
import { PG_POOL } from '../database/database.module.js'
import { transaction } from '../database/transaction.js'
import { PaymentService } from '../payments/payment.service.js'
import type { BookingView, CreateBookingDto } from './bookings.dto.js'

/** How long reserved tickets stay held while payment runs. */
export const HOLD_DURATION = '5 minutes'

interface BookingRow {
  id: string
  user_id: string
  status: BookingView['status']
  total_cents: number
  created_at: Date
}

type Reservation =
  | { kind: 'new'; bookingId: string; totalCents: number; ticketCount: number }
  | { kind: 'existing'; booking: BookingRow; totalCents: number }

/** Thrown inside the confirm transaction when some holds were lost. */
class HoldLostError extends Error {}

@Injectable()
export class BookingsService {
  constructor(
    @Inject(PG_POOL) private readonly db: pg.Pool,
    private readonly payments: PaymentService,
  ) {}

  /**
   * Books tickets atomically: all requested tiers or nothing.
   * @param idempotencyKey Client key; a repeat returns the original booking.
   * @throws {ApiException} 400 unknown tier; 402 payment declined;
   *   409 not enough tickets, hold expired, or same key still in progress;
   *   422 key reused for a different request.
   */
  async create(idempotencyKey: string, dto: CreateBookingDto): Promise<BookingView> {
    const reservation = await this.reserve(idempotencyKey, dto)
    if (reservation.kind === 'existing') {
      return this.replay(reservation.booking, dto.userId, reservation.totalCents)
    }

    const { bookingId, totalCents, ticketCount } = reservation
    // Deliberately outside any transaction; if this throws, the holds simply expire.
    const paid = await this.payments.charge({
      bookingId,
      amountCents: totalCents,
      simulateFailure: dto.simulatePaymentFailure,
    })
    if (!paid) {
      await this.release(bookingId)
      throw new ApiException(HttpStatus.PAYMENT_REQUIRED, 'PAYMENT_FAILED', 'Payment was declined; no tickets were booked', {
        bookingId,
      })
    }

    await this.confirm(bookingId, ticketCount)
    return this.findView(bookingId)
  }

  /** Step 1: insert the booking and hold tickets for every tier, or roll back. */
  private reserve(idempotencyKey: string, dto: CreateBookingDto): Promise<Reservation> {
    return transaction(this.db, async (client) => {
      // Total comes from server-side prices only, in integer cents.
      const { rows: tiers } = await client.query<{ code: string; price_cents: number }>(
        'SELECT code, price_cents FROM tiers WHERE code = ANY($1)',
        [dto.items.map((i) => i.tier)],
      )
      const prices = new Map(tiers.map((t) => [t.code, t.price_cents]))
      const unknown = dto.items.filter((i) => !prices.has(i.tier))
      if (unknown.length > 0) {
        throw new ApiException(HttpStatus.BAD_REQUEST, 'UNKNOWN_TIER', 'Unknown tier', {
          tiers: unknown.map((i) => i.tier),
        })
      }
      const totalCents = dto.items.reduce((sum, i) => sum + prices.get(i.tier)! * i.quantity, 0)

      // Idempotency: a duplicate key inserts nothing and we return the original.
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO bookings (user_id, idempotency_key, total_cents)
         VALUES ($1, $2, $3)
         ON CONFLICT (idempotency_key) DO NOTHING
         RETURNING id`,
        [dto.userId, idempotencyKey, totalCents],
      )
      const bookingId = inserted.rows[0]?.id
      if (!bookingId) {
        const { rows } = await client.query<BookingRow>(
          'SELECT id, user_id, status, total_cents, created_at FROM bookings WHERE idempotency_key = $1',
          [idempotencyKey],
        )
        return { kind: 'existing', booking: rows[0]!, totalCents }
      }

      for (const item of dto.items) {
        // Row locks + SKIP LOCKED: concurrent buyers never pick the same ticket.
        // `status <> 'sold'` lets the planner use the partial index.
        const { rowCount } = await client.query(
          `WITH picked AS (
             SELECT id FROM tickets
             WHERE tier_code = $1
               AND status <> 'sold'
               AND (status = 'available' OR held_until < now())
             ORDER BY id
             LIMIT $2
             FOR UPDATE SKIP LOCKED
           )
           UPDATE tickets t
           SET status = 'held', booking_id = $3, held_until = now() + $4::interval
           FROM picked
           WHERE t.id = picked.id`,
          [item.tier, item.quantity, bookingId, HOLD_DURATION],
        )
        // Short on any tier: throwing rolls back the booking and every hold.
        // `available` may briefly undercount: rows locked by buyers who later roll back are skipped.
        if ((rowCount ?? 0) < item.quantity) {
          throw new ApiException(HttpStatus.CONFLICT, 'INSUFFICIENT_INVENTORY', `Not enough ${item.tier} tickets left`, {
            tier: item.tier,
            requested: item.quantity,
            available: rowCount ?? 0,
          })
        }
      }

      return {
        kind: 'new',
        bookingId,
        totalCents,
        ticketCount: dto.items.reduce((n, i) => n + i.quantity, 0),
      }
    })
  }

  /** Step 3a: held → sold, only for rows this booking still owns. */
  private async confirm(bookingId: string, ticketCount: number) {
    try {
      await transaction(this.db, async (client) => {
        const { rowCount } = await client.query(
          `UPDATE tickets SET status = 'sold', held_until = NULL
           WHERE booking_id = $1 AND status = 'held'`,
          [bookingId],
        )
        // A hold expired and was taken by someone else: never sell it twice.
        if (rowCount !== ticketCount) throw new HoldLostError()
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

  /** Step 3b: return this booking's holds to the pool and mark it failed. */
  private async release(bookingId: string) {
    await transaction(this.db, async (client) => {
      await client.query(
        `UPDATE tickets SET status = 'available', booking_id = NULL, held_until = NULL
         WHERE booking_id = $1 AND status = 'held'`,
        [bookingId],
      )
      await client.query(`UPDATE bookings SET status = 'failed' WHERE id = $1`, [bookingId])
    })
  }

  /** Answers a repeated idempotency key with the original outcome. */
  private async replay(booking: BookingRow, userId: string, totalCents: number): Promise<BookingView> {
    if (booking.user_id !== userId || booking.total_cents !== totalCents) {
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
        throw new ApiException(HttpStatus.PAYMENT_REQUIRED, 'PAYMENT_FAILED', 'This booking failed; no tickets were booked', {
          bookingId: booking.id,
        })
      case 'pending':
        throw new ApiException(HttpStatus.CONFLICT, 'BOOKING_IN_PROGRESS', 'This booking is still being processed', {
          bookingId: booking.id,
        })
    }
  }

  /** Loads a booking with its tickets. */
  private async findView(bookingId: string): Promise<BookingView> {
    const [{ rows: bookings }, { rows: tickets }] = await Promise.all([
      this.db.query<BookingRow>(
        'SELECT id, user_id, status, total_cents, created_at FROM bookings WHERE id = $1',
        [bookingId],
      ),
      this.db.query<{ id: string; tier_code: string }>(
        'SELECT id, tier_code FROM tickets WHERE booking_id = $1 ORDER BY id',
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
      tickets: tickets.map((t) => ({ id: Number(t.id), tier: t.tier_code })),
    }
  }
}
