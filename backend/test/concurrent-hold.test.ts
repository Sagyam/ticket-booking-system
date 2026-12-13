import { describe, expect, it } from 'vitest'
import { book, db, holdSeat, SEATS, seatRow } from './helpers.js'

describe('many users holding the same seat at once', () => {
  it('lets exactly one of 100 users hold it; the rest get SEAT_TAKEN', async () => {
    const users = Array.from({ length: 100 }, (_, i) => `racer-${i}`)

    const results = await Promise.all(users.map((u) => holdSeat(u, SEATS.vip1)))

    const winners = results.flatMap((r, i) => (r.status === 200 ? [users[i]!] : []))
    const losers = results.filter((r) => r.status !== 200)
    expect(winners).toHaveLength(1)
    expect(losers).toHaveLength(99)
    for (const r of losers) {
      expect(r.status).toBe(409)
      expect(r.body.error).toBe('SEAT_TAKEN')
    }

    const winner = winners[0]!
    expect(await seatRow(SEATS.vip1)).toMatchObject({ status: 'held', held_by: winner })

    // The winner's hold is real: they can buy the seat.
    const booking = await book('race-winner', { userId: winner, seatIds: [SEATS.vip1] })
    expect(booking.status).toBe(201)
    expect(booking.body.status).toBe('confirmed')
  })

  it('sells the seat once when 100 users each hold-and-book it at once', async () => {
    const users = Array.from({ length: 100 }, (_, i) => `buyer-${i}`)

    const results = await Promise.all(
      users.map(async (userId) => {
        const hold = await holdSeat(userId, SEATS.vip1)
        if (hold.status !== 200) return hold
        return book(`key-${userId}`, { userId, seatIds: [SEATS.vip1] })
      }),
    )

    expect(results.filter((r) => r.status === 201)).toHaveLength(1)

    const { rows } = await db.query(
      `SELECT b.id FROM bookings b WHERE b.status = 'confirmed' AND $1 = ANY (b.seat_ids)`,
      [SEATS.vip1],
    )
    expect(rows).toHaveLength(1)
    expect(await seatRow(SEATS.vip1)).toMatchObject({ status: 'sold', booking_id: rows[0].id })
  })
})
