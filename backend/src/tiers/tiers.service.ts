import { Inject, Injectable } from '@nestjs/common'
import type pg from 'pg'
import { PG_POOL } from '../database/database.module.js'

/** A seat as anyone can see it. Whose cart a held seat is in stays private. */
export interface SeatView {
  id: number
  row: string
  number: number
  status: 'available' | 'held' | 'sold'
}

/** A ticket tier with its seats and live availability. */
export interface TierView {
  code: string
  name: string
  priceCents: number
  remaining: number
  seats: SeatView[]
}

@Injectable()
export class TiersService {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  /** All tiers, most expensive first, each with every seat. An expired hold shows as available. */
  async findAll(): Promise<TierView[]> {
    const { rows } = await this.pool.query<TierView>(`
      WITH seat AS (
        SELECT tier_code, id, seat_row, seat_number,
               CASE
                 WHEN status = 'sold' THEN 'sold'
                 WHEN status = 'held' AND held_until > now() THEN 'held'
                 ELSE 'available'
               END AS state
        FROM tickets
      )
      SELECT t.code,
             t.name,
             t.price_cents AS "priceCents",
             count(*) FILTER (WHERE s.state = 'available')::int AS remaining,
             json_agg(
               json_build_object('id', s.id, 'row', s.seat_row, 'number', s.seat_number, 'status', s.state)
               ORDER BY s.seat_row, s.seat_number
             ) AS seats
      FROM tiers t
      JOIN seat s ON s.tier_code = t.code
      GROUP BY t.code
      ORDER BY t.price_cents DESC, t.code`)
    return rows
  }
}
