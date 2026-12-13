import { describe, expect, it } from 'vitest'
import { book, db, holdSeat, SEATS, seatRow, waitForCartExpiry } from './helpers.js'

describe('checkout after the cart expired', () => {
  it('refuses the original checkout once someone else took the seat, and sells it only once', async () => {
    expect((await holdSeat('alice', SEATS.vip1)).status).toBe(200)
    await waitForCartExpiry()

    // Alice's hold lapsed, so the seat is fair game again.
    expect((await holdSeat('bob', SEATS.vip1)).status).toBe(200)

    const late = await book('alice-late', { userId: 'alice', seatIds: [SEATS.vip1] })
    expect(late.status).toBe(409)
    expect(late.body.error).toBe('NOT_IN_CART')
    expect(late.body.details).toEqual({ seatIds: [SEATS.vip1] })
    // Bob's hold is untouched by Alice's failed attempt.
    expect(await seatRow(SEATS.vip1)).toMatchObject({ status: 'held', held_by: 'bob', booking_id: null })

    const bobs = await book('bob-1', { userId: 'bob', seatIds: [SEATS.vip1] })
    expect(bobs.status).toBe(201)
    expect(bobs.body).toMatchObject({ userId: 'bob', status: 'confirmed', tickets: [{ id: SEATS.vip1 }] })

    // Alice's refused attempt left no booking behind; Bob's is the only one.
    const { rows } = await db.query<{ user_id: string; status: string }>('SELECT user_id, status FROM bookings')
    expect(rows).toEqual([{ user_id: 'bob', status: 'confirmed' }])
    expect(await seatRow(SEATS.vip1)).toMatchObject({ status: 'sold', booking_id: bobs.body.id })
  })

  it('refuses the whole order when only some of its seats were lost', async () => {
    expect((await holdSeat('alice', SEATS.vip1)).status).toBe(200)
    expect((await holdSeat('alice', SEATS.vip2)).status).toBe(200)
    await waitForCartExpiry()
    expect((await holdSeat('bob', SEATS.vip2)).status).toBe(200)

    const late = await book('alice-late', { userId: 'alice', seatIds: [SEATS.vip1, SEATS.vip2] })
    expect(late.status).toBe(409)
    expect(late.body.error).toBe('NOT_IN_CART')

    // No partial booking: neither seat went to Alice.
    expect(await seatRow(SEATS.vip1)).toMatchObject({ booking_id: null })
    expect(await seatRow(SEATS.vip2)).toMatchObject({ held_by: 'bob', booking_id: null })
    expect((await db.query('SELECT 1 FROM bookings')).rowCount).toBe(0)
  })
})
