import { describe, expect, it } from 'vitest'
import { book, db, holdSeat, SEATS } from './helpers.js'

const order = { userId: 'alice', seatIds: [SEATS.vip1, SEATS.frontRow1] }

async function holdOrder() {
  for (const seatId of order.seatIds) expect((await holdSeat(order.userId, seatId)).status).toBe(200)
}

const bookingCount = async () => Number((await db.query('SELECT count(*) FROM bookings')).rows[0].count)

describe('Idempotency-Key', () => {
  it('returns the original booking when the same request is sent twice', async () => {
    await holdOrder()

    const first = await book('checkout-1', order)
    const retry = await book('checkout-1', order)

    expect(first.status).toBe(201)
    expect(first.body).toMatchObject({ status: 'confirmed', totalCents: 15_000 })
    expect(retry.status).toBe(201)
    expect(retry.body).toEqual(first.body)
    expect(await bookingCount()).toBe(1)
  })

  it('creates one booking when the same request is sent twice at once', async () => {
    await holdOrder()

    const results = await Promise.all([book('checkout-1', order), book('checkout-1', order)])

    // One request does the work. The other either waits and replays it, or
    // arrives mid-payment and is told the booking is still in progress.
    const created = results.filter((r) => r.status === 201)
    expect(created.length).toBeGreaterThanOrEqual(1)
    for (const r of results) {
      if (r.status === 201) expect(r.body.id).toBe(created[0]!.body.id)
      else expect(r.body.error).toBe('BOOKING_IN_PROGRESS')
    }
    expect(await bookingCount()).toBe(1)

    // Once the first finishes, a retry gets the confirmed booking.
    const later = await book('checkout-1', order)
    expect(later.body).toEqual(created[0]!.body)
  })

  it('replays a failed payment as failed instead of charging again', async () => {
    await holdOrder()

    const first = await book('checkout-1', { ...order, simulatePaymentFailure: true })
    // Same key, and this time payment would succeed: still the original outcome.
    const retry = await book('checkout-1', order)

    expect(first.status).toBe(402)
    expect(retry.status).toBe(402)
    expect(retry.body.details).toEqual(first.body.details)
    expect(await bookingCount()).toBe(1)
  })

  it('rejects a key reused for different seats', async () => {
    await holdOrder()
    expect((await book('checkout-1', { ...order, seatIds: [SEATS.vip1] })).status).toBe(201)

    const reused = await book('checkout-1', { ...order, seatIds: [SEATS.frontRow1] })

    expect(reused.status).toBe(422)
    expect(reused.body.error).toBe('IDEMPOTENCY_KEY_REUSED')
    expect(await bookingCount()).toBe(1)
  })
})
